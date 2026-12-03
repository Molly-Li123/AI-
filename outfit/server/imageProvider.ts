import sharp from 'sharp';
import { DEFAULT_IMAGE_CONCURRENCY } from '../shared/generation';
import type { OutfitFilters, OutfitResult, OutfitStrategy } from '../src/types';
import { buildImagePrompt } from '../src/utils/promptBuilder';

export type ProviderConfig = { apiKey?: string; baseUrl?: string; model?: string; imageField?: string; imageUrlHosts?: string; size?: string; quality?: string; outputFormat?: 'png' | 'jpeg' | 'webp'; timeoutMs?: number };
type Input = { image: Buffer; filters: OutfitFilters; strategies: OutfitStrategy[] };

export class ProviderError extends Error {
  readonly code: string;
  readonly status: number;
  readonly retryable: boolean;
  recoveryUrl?: string;
  constructor(message: string, code: string, status = 502, retryable = false) { super(message); this.name = 'ProviderError'; this.code = code; this.status = status; this.retryable = retryable; }
}

export async function prepareReference(buffer: Buffer): Promise<{ image: Buffer; mimeType: 'image/png' }> {
  try {
    const image = await sharp(buffer, { limitInputPixels: 40_000_000 }).rotate().resize({ width: 2048, height: 2048, fit: 'inside', withoutEnlargement: true }).png().toBuffer();
    return { image, mimeType: 'image/png' };
  } catch {
    throw new ProviderError('图片文件无法读取，请换一张清晰的 JPG、PNG 或 WEBP 图片。', 'INVALID_IMAGE', 400);
  }
}

export async function prepareProviderReference(buffer: Buffer): Promise<Buffer> {
  return sharp(buffer, { limitInputPixels:40_000_000 }).rotate().resize({width:1536,height:1536,fit:'inside',withoutEnlargement:true}).flatten({background:'#fff'}).jpeg({quality:92,chromaSubsampling:'4:4:4'}).toBuffer();
}

function referenceFile(buffer: Buffer, name: string) {
  const jpeg = buffer[0] === 0xff && buffer[1] === 0xd8;
  const webp = buffer.toString('ascii',8,12) === 'WEBP';
  const extension = jpeg ? 'jpeg' : webp ? 'webp' : 'png';
  return { blob:new Blob([new Uint8Array(buffer)],{type:'image/'+extension}), name:name+'.'+extension };
}

function getErrorMessage(raw: string): string {
  try {
    const body = JSON.parse(raw) as { error?: { message?: string } | string; message?: string };
    const error = typeof body.error === 'string' ? body.error : body.error?.message;
    return error || body.message || '图片服务暂时不可用，请稍后重试。';
  } catch { return '图片服务暂时不可用，请稍后重试。'; }
}

async function downloadTrustedImage(url: string, hosts: string, timeout: number, freshConnection = false): Promise<string | null> {
  const imageUrl = new URL(url);
  const allowedHosts = hosts.split(',').map(host => host.trim().toLowerCase()).filter(Boolean);
  if (imageUrl.protocol !== 'https:' || !allowedHosts.includes(imageUrl.hostname.toLowerCase())) return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), Math.min(timeout, 60_000));
  try {
    const response = await fetch(imageUrl, { signal: controller.signal, redirect: 'error', ...(freshConnection ? {headers:{Connection:'close'}} : {}) });
    if (!response.ok || !response.body) throw new Error('Image download failed');
    const mimeType = response.headers.get('content-type')?.split(';')[0].trim().toLowerCase() || '';
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(mimeType)) throw new Error('Invalid image content type');
    const limit = 20 * 1024 * 1024;
    const declaredSize = Number(response.headers.get('content-length') || 0);
    if (declaredSize > limit) throw new Error('Image is too large');
    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let total = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > limit) { await reader.cancel(); throw new Error('Image is too large'); }
      chunks.push(value);
    }
    const image = Buffer.concat(chunks.map(chunk => Buffer.from(chunk)));
    return validateImageData(image.toString('base64'));
  } finally { clearTimeout(timer); }
}

export async function recoverGeneratedImage(url: string, config: ProviderConfig): Promise<string> {
  if (!config.imageUrlHosts) throw new ProviderError('图片下载地址未配置，请检查服务设置。','PROVIDER_IMAGE_DOWNLOAD',502);
  for (let attempt=0;attempt<3;attempt++) {
    try {
      const data = await downloadTrustedImage(url,config.imageUrlHosts,Math.min(config.timeoutMs || 180000,25000),attempt>0);
      if (data) return data;
      throw new Error('Untrusted image URL');
    } catch (cause) {
      console.warn('[outfit-download]',JSON.stringify({host:new URL(url).hostname,attempt:attempt+1,error:cause instanceof Error?cause.message:'download failed',cause:cause instanceof Error && 'cause' in cause?String(cause.cause):undefined}));
      if (attempt===2) { const error = new ProviderError('图片已生成，下载暂未完成；补图时会优先下载原结果，不重复生成。','PROVIDER_IMAGE_DOWNLOAD',502); error.recoveryUrl=url; throw error; }
      await new Promise(resolve=>setTimeout(resolve,1500*2**attempt));
    }
  }
  throw new ProviderError('图片下载失败。','PROVIDER_IMAGE_DOWNLOAD',502);
}

export async function generateImage(image: Buffer, filters: OutfitFilters, strategy: OutfitStrategy, config: ProviderConfig, styleReference?: Buffer): Promise<string> {
  const timeout = Math.max(10_000, Math.min(config.timeoutMs || 180_000, 300_000));
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  try {
    const form = new FormData();
    form.set('model', config.model || 'gpt-image-2.5-sunburst');
    form.set('prompt', buildImagePrompt(filters, strategy));
    form.set('size', config.size || '1024x1536');
    form.set('output_format', config.outputFormat || 'jpeg');
    if (config.quality) form.set('quality', config.quality);
    const field = config.imageField || 'image[]';
    const original = referenceFile(image,'outfit-reference');
    form.append(field,original.blob,original.name);
    if (styleReference) { const anchor = referenceFile(styleReference,'style-and-person-reference'); form.append(field,anchor.blob,anchor.name); }

    const base = (config.baseUrl || 'https://api.openai.com/v1').replace(/\/+$/, '');
    const response = await fetch(`${base}/images/edits`, {
      method: 'POST', headers: { Authorization: `Bearer ${config.apiKey}` }, body: form, signal: controller.signal,
    });
    if (!response.ok) {
      const message = getErrorMessage(await response.text());
      const code = response.status === 401 || response.status === 403 ? 'PROVIDER_AUTH' : response.status === 429 ? 'PROVIDER_RATE_LIMIT' : 'PROVIDER_ERROR';
      throw new ProviderError(message, code, 502, response.status === 429 || response.status >= 500);
    }
    const payload = await response.json() as { data?: Array<{ b64_json?: string; url?: string }> };
    const item = payload.data?.[0];
    if (item?.b64_json) return validateImageData(item.b64_json);
    if (item?.url) {
      if (!config.imageUrlHosts) return item.url;
      return await recoverGeneratedImage(item.url, config);
    }
    throw new ProviderError('图片服务返回了空结果，请稍后重试。', 'EMPTY_IMAGE', 502, true);
  } catch (error) {
    if (error instanceof ProviderError) throw error;
    if (error instanceof Error && error.name === 'AbortError') throw new ProviderError('单张搭配图生成超时，请再试一次。', 'PROVIDER_TIMEOUT', 504, true);
    throw new ProviderError('暂时连接不上图片服务，请检查网络和服务地址后重试。', 'PROVIDER_UNAVAILABLE', 502, true);
  } finally { clearTimeout(timer); }
}

export async function generateResults({ image, filters, strategies }: Input, config: ProviderConfig): Promise<OutfitResult[]> {
  const reference = await prepareProviderReference(image);
  const results: OutfitResult[] = new Array(strategies.length);
  let cursor = 0;
  const concurrency = Math.max(1, Math.min(Number(process.env.IMAGE_API_CONCURRENCY) || DEFAULT_IMAGE_CONCURRENCY, 4, strategies.length));
  const workers = Array.from({ length: concurrency }, async () => {
    while (cursor < strategies.length) {
      const index = cursor++;
      const strategy = strategies[index];
      try {
        const imageUrl = await generateImage(reference, filters, strategy, config);
        results[index] = { ...strategy, imageUrl, style: filters.style, scene: filters.scene, season: filters.season };
      } catch (error) {
        results[index] = { ...strategy, imageUrl: null, style: filters.style, scene: filters.scene, season: filters.season, error: error instanceof Error ? error.message : '这一套图片生成失败。' };
      }
    }
  });
  await Promise.all(workers);
  return results;
}

async function validateImageData(base64: string): Promise<string> {
  try {
    const buffer = Buffer.from(base64, 'base64');
    if (buffer.length > 20 * 1024 * 1024) throw new Error('large image');
    const metadata = await sharp(buffer, { limitInputPixels: 40_000_000 }).metadata();
    if (!metadata.width || !metadata.height || Math.min(metadata.width, metadata.height) < 256 || !['png', 'jpeg', 'webp'].includes(metadata.format || '')) throw new Error('invalid image');
    const stats = await sharp(buffer).resize({width:160,height:160,fit:'inside'}).stats();
    if (stats.channels.every(channel => channel.stdev < 0.5)) throw new Error('blank image');
    return 'data:image/' + metadata.format + ';base64,' + base64;
  } catch { throw new ProviderError('图片服务返回了损坏的图片，请补生成这一张。', 'INVALID_OUTPUT', 502, true); }
}

export async function generateWithRetry(image: Buffer, filters: OutfitFilters, strategy: OutfitStrategy, config: ProviderConfig, onAttempt: (attempt: number) => Promise<void> = async () => {}, styleReference?: Buffer): Promise<string> {
  for (let attempt = 1; attempt <= 3; attempt++) {
    await onAttempt(attempt);
    try { return await generateImage(image, filters, strategy, config, styleReference); }
    catch (error) {
      if (!(error instanceof ProviderError) || !error.retryable || attempt === 3) throw error;
      await new Promise(resolve => setTimeout(resolve, Math.min(8000, 1000 * 2 ** (attempt - 1))));
    }
  }
  throw new ProviderError('图片生成失败。', 'PROVIDER_ERROR');
}
