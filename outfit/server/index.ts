import 'dotenv/config';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import express from 'express';
import multer from 'multer';
import { z } from 'zod';
import { ACCEPTED_IMAGE_TYPES, ITEM_TYPES, SCENES, SEASONS, STYLES } from '../shared/options';
import type { OutfitFilters, OutfitStrategy } from '../src/types';
import { ProviderError, generateResults, prepareReference, type ProviderConfig } from './imageProvider';
import { HistoryStore } from './historyStore';
import { GenerationQueue } from './generationQueue';

const app = express();
const port = Number(process.env.PORT) || 3001;
const store = new HistoryStore();
const providerConfig: ProviderConfig = {
  apiKey: process.env.IMAGE_API_KEY, baseUrl: process.env.IMAGE_API_BASE_URL,
  model: process.env.IMAGE_API_MODEL, imageField: process.env.IMAGE_API_IMAGE_FIELD,
  imageUrlHosts: process.env.IMAGE_API_IMAGE_URL_HOSTS, size: process.env.IMAGE_API_SIZE,
  quality: process.env.IMAGE_API_QUALITY, outputFormat: process.env.IMAGE_API_OUTPUT_FORMAT === 'png' ? 'png' : 'jpeg', timeoutMs: Number(process.env.IMAGE_API_TIMEOUT_MS) || undefined,
};
const jobs = new GenerationQueue(store, providerConfig);
const createLocks = new Map<string, Promise<unknown>>();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024, files: 1 }, fileFilter: (_request, file, done) => {
  if (ACCEPTED_IMAGE_TYPES.includes(file.mimetype)) done(null, true);
  else done(new Error('请上传 JPG、PNG 或 WEBP 格式的图片。'));
} });

const objectSchema = z.object({ id: z.string().max(40), title: z.string().max(120), description: z.string().max(500), items: z.array(z.string().max(100)).min(1).max(8), direction: z.string().max(60) });
const choices = { itemType: ITEM_TYPES, style: STYLES, scene: SCENES, season: SEASONS } as const;

app.use('/api', (request, response, next) => {
  const origin = request.headers.origin;
  const localOrigins = new Set(['http://127.0.0.1:5173', 'http://localhost:5173']);
  if (origin && localOrigins.has(origin)) {
    response.setHeader('Access-Control-Allow-Origin', origin);
    response.setHeader('Vary', 'Origin');
    response.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    response.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  }
  if (request.method === 'OPTIONS') return response.sendStatus(origin && localOrigins.has(origin) ? 204 : 403);
  next();
});

app.get('/api/health', (_request, response) => response.json({ ok: true, imageProvider: process.env.IMAGE_API_KEY ? 'configured' : 'not-configured' }));
app.use(express.json({ limit: '8kb' }));

const profileSchema = z.object({
  gender: z.enum(['默认', '女', '男']).default('默认'),
  age: z.number().int().min(5).max(100).optional(),
  height: z.number().min(80).max(250).optional(),
  weight: z.number().min(15).max(300).optional(),
});

app.get('/api/history', async (_request, response, next) => {
  try { response.setHeader('Cache-Control', 'no-store'); response.json({ records: await store.list() }); } catch (error) { next(error); }
});
app.get('/api/generations/:id', async (request, response, next) => {
  try {
    const record = await store.get(request.params.id);
    if (!record) return response.status(404).json({ error: '未找到这次生成记录。' });
    response.setHeader('Cache-Control', 'no-store'); return response.json(record);
  } catch(error) { return next(error); }
});
app.get('/api/generations/:id/events', async (request, response, next) => {
  try {
    const record = await store.get(request.params.id);
    if (!record) return response.status(404).json({ error: '未找到这次生成记录。' });
    response.setHeader('Content-Type','text/event-stream');
    response.setHeader('Cache-Control','no-cache, no-transform');
    response.setHeader('Connection','keep-alive');
    response.setHeader('X-Accel-Buffering','no');
    response.flushHeaders();
    let closed = false;
    const send = (snapshot: string) => { if (!closed) response.write('event: generation\ndata: ' + snapshot + '\n\n'); };
    const unsubscribe = store.subscribe(record.id,send);
    const latest = await store.get(record.id);
    send(JSON.stringify(latest || record));
    const heartbeat = setInterval(() => { if (!closed) response.write(': keepalive\n\n'); },15000);
    response.once('close', () => { closed=true; clearInterval(heartbeat); unsubscribe(); });
  } catch(error) { next(error); }
});
app.get('/api/media/:id/:file', async (request, response, next) => {
  if (!store.validId(request.params.id) || !/^(reference\.png|look-[1-4]-color-[1-4]\.webp)$/.test(request.params.file)) return response.sendStatus(404);
  const record = await store.get(request.params.id);
  if (!record) return response.sendStatus(404);
  response.setHeader('X-Content-Type-Options', 'nosniff');
  return response.sendFile(path.resolve(store.root, request.params.id, request.params.file), { dotfiles: 'allow' }, error => { if (error) next(error); });
});
app.post('/api/generations', upload.single('image'), async (request, response, next) => {
  try {
    if (!request.file) throw new ProviderError('请先上传单品照片。', 'IMAGE_REQUIRED', 400);
    const filters = { itemType: '', style: '', scene: '', season: '' } as OutfitFilters;
    for (const key of Object.keys(choices) as Array<keyof OutfitFilters>) {
      if (!(choices[key] as readonly string[]).includes(request.body[key])) throw new ProviderError('请选择单品类型、风格、场景和季节。', 'FILTER_REQUIRED', 400);
      Object.assign(filters, { [key]: request.body[key] });
    }
    const requirements = typeof request.body.requirements === 'string' ? request.body.requirements.trim() : '';
    if (requirements.length > 1200) throw new ProviderError('具体想法请控制在 1200 字以内。', 'INVALID_REQUIREMENTS', 400);
    let rawProfile: unknown;
    try { rawProfile = JSON.parse(request.body.profile || '{}'); } catch { throw new ProviderError('人物设置格式不正确。', 'INVALID_PROFILE', 400); }
    const profile = profileSchema.safeParse(rawProfile);
    if (!profile.success) throw new ProviderError('请检查年龄（5–100）、身高（80–250 cm）与体重（15–300 kg）。', 'INVALID_PROFILE', 400);
    if (!providerConfig.apiKey) throw new ProviderError('图片服务尚未配置。', 'API_KEY_MISSING', 503);
    const requestedId = String(request.body.requestId || '');
    if (!store.validId(requestedId)) throw new ProviderError('请求编号不正确，请刷新重试。', 'INVALID_REQUEST_ID', 400);
    const previous = createLocks.get(requestedId);
    if (previous) return response.status(202).json(await previous);
    const operation = (async () => {
      const existing = await store.get(requestedId);
      if (existing) return existing;
      const reference = await prepareReference(request.file!.buffer);
      return store.create(reference.image, request.file!.originalname, filters, requirements, profile.data, requestedId);
    })();
    createLocks.set(requestedId, operation);
    try { const record = await operation; if (record.status === 'queued') jobs.enqueue(record.id); return response.status(202).json(record); }
    finally { createLocks.delete(requestedId); }
  } catch(error) { return next(error); }
});
app.post('/api/generations/:id/regenerate', async (request, response, next) => {
  try {
    const parsed = z.object({ requestId:z.uuid(), requirements:z.string().trim().max(1200).default('') }).safeParse(request.body);
    if (!parsed.success) return response.status(400).json({ error:'请检查重新生成要求（最多1200字）与请求编号。' });
    const source = await store.get(request.params.id);
    if (!source) return response.status(404).json({ error:'未找到原来的生成记录。' });
    if (jobs.isActive(source.id)) return response.status(409).json({ error:'请等这一轮完成后再重新生成。' });
    if (!providerConfig.apiKey) throw new ProviderError('图片服务尚未配置。','API_KEY_MISSING',503);
    const id = parsed.data.requestId;
    const previous = createLocks.get(id);
    if (previous) return response.status(202).json(await previous);
    const operation = (async () => {
      const existing = await store.get(id);
      if (existing) return existing;
      const inherited = [source.requirements,source.regenerationRequirements ? '之前的调整：' + source.regenerationRequirements : ''].filter(Boolean).join('\n\n');
      return store.create(await store.reference(source.id),source.originalName,source.filters,inherited,source.profile,id,{parentId:source.id,regenerationRequirements:parsed.data.requirements,garmentTone:source.garmentTone});
    })();
    createLocks.set(id,operation);
    try { const record = await operation; if (record.status === 'queued') jobs.enqueue(record.id); return response.status(202).json(record); }
    finally { createLocks.delete(id); }
  } catch(error) { return next(error); }
});
app.post('/api/generations/:id/retry', async (request, response, next) => {
  try {
    const record = await store.get(request.params.id);
    if (!record) return response.status(404).json({ error: '未找到这次生成记录。' });
    if (jobs.isActive(record.id)) return response.status(409).json({ error: '这一轮还在生成，请完成后再补图。' });
    const variantId = request.body?.variantId;
    if (variantId !== undefined && typeof variantId !== 'string') return response.status(400).json({ error: '补图编号不正确。' });
    let changed = false;
    for (const variant of record.groups.flatMap(group => group.variants)) {
      if (variant.status === 'failed' && (!variantId || variant.id === variantId)) { variant.status = 'pending'; delete variant.error; changed = true; }
    }
    if (!changed) return response.status(400).json({ error: '没有需要补生成的图片。' });
    record.status = 'queued'; await store.save(record); jobs.enqueue(record.id);
    return response.status(202).json(record);
  } catch(error) { return next(error); }
});

app.post('/api/outfit-generate', (request, response, next) => {
  const requestId = randomUUID();
  const startedAt = Date.now();
  response.setHeader('X-Request-Id', requestId);
  response.once('finish', () => console.info(`[outfit-generate] ${JSON.stringify({ requestId, status: response.statusCode, durationMs: Date.now() - startedAt })}`));
  upload.single('image')(request, response, error => error ? next(error) : next());
}, async (request, response, next) => {
  try {
    if (!request.file) throw new ProviderError('请先上传单品照片。', 'IMAGE_REQUIRED', 400);
    const values: OutfitFilters = { itemType: '', style: '', scene: '', season: '' };
    for (const key of Object.keys(choices) as Array<keyof OutfitFilters>) {
      const value = request.body[key];
      if (!(choices[key] as readonly string[]).includes(value)) throw new ProviderError('请选择单品类型、风格、场景和季节。', 'FILTER_REQUIRED', 400);
      Object.assign(values, { [key]: value });
    }
    let rawStrategies: unknown;
    try { rawStrategies = JSON.parse(request.body.strategies || ''); } catch { throw new ProviderError('搭配方案格式不正确，请重新生成。', 'INVALID_STRATEGIES', 400); }
    const parsed = z.array(objectSchema).length(4).safeParse(rawStrategies);
    if (!parsed.success) throw new ProviderError('需要提供 4 套有效的搭配方案，请重新生成。', 'INVALID_STRATEGIES', 400);
    if (!process.env.IMAGE_API_KEY) throw new ProviderError('图片生成服务尚未连接，暂时无法生成搭配图。完成服务配置后即可使用。', 'API_KEY_MISSING', 503);
    const imageBaseUrl = process.env.IMAGE_API_BASE_URL || 'https://api.openai.com/v1';
    const strategies = parsed.data as OutfitStrategy[];
    const results = await generateResults({ image: request.file.buffer, filters: values, strategies }, {
      apiKey: process.env.IMAGE_API_KEY, baseUrl: imageBaseUrl,
      model: process.env.IMAGE_API_MODEL, imageField: process.env.IMAGE_API_IMAGE_FIELD,
      imageUrlHosts: process.env.IMAGE_API_IMAGE_URL_HOSTS,
      size: process.env.IMAGE_API_SIZE, quality: process.env.IMAGE_API_QUALITY, outputFormat: process.env.IMAGE_API_OUTPUT_FORMAT === 'png' ? 'png' : 'jpeg',
      timeoutMs: Number(process.env.IMAGE_API_TIMEOUT_MS) || undefined,
    });
    if (results.every(result => !result.imageUrl)) return response.status(502).json({ error: results[0]?.error || '生成失败，请重试。', results });
    return response.json({ results });
  } catch (error) { return next(error); }
});

app.use((error: unknown, _request: express.Request, response: express.Response, _next: express.NextFunction) => {
  if (error instanceof multer.MulterError) {
    const status = error.code === 'LIMIT_FILE_SIZE' ? 413 : 400;
    return response.status(status).json({ code: error.code, error: error.code === 'LIMIT_FILE_SIZE' ? '图片请控制在 10 MB 以内。' : '图片上传失败，请重试。' });
  }
  if (error instanceof ProviderError) return response.status(error.status).json({ code: error.code, error: error.message });
  if (error instanceof Error) return response.status(400).json({ code: 'INVALID_UPLOAD', error: error.message });
  return response.status(500).json({ code: 'INTERNAL_ERROR', error: '服务暂时出错，请稍后重试。' });
});

const currentDir = path.dirname(fileURLToPath(import.meta.url));
if (process.env.NODE_ENV === 'production') {
  const distPath = path.resolve(currentDir, '../dist');
  app.use(express.static(distPath));
  app.get('*splat', (_request, response) => response.sendFile(path.join(distPath, 'index.html')));
}

await jobs.initialize();
app.listen(port, '127.0.0.1', () => {
  console.log(`OutfitMatch API ready at http://127.0.0.1:${port}`);
  if (!process.env.IMAGE_API_KEY) console.log('Add IMAGE_API_KEY to .env to enable real image generation.');
});
