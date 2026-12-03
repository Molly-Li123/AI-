import { testImage } from './fixtures';
import assert from 'node:assert/strict';
import test from 'node:test';
import sharp from 'sharp';
import { generateImage, generateResults, prepareReference, ProviderError } from '../server/imageProvider';
import { buildOutfitStrategies } from '../src/utils/promptBuilder';

const filters = { itemType: '外套' as const, style: '极简通勤' as const, scene: '上班' as const, season: '春秋' as const };

test('sends the reference image separately with four distinct prompts and preserves individual failures', async () => {
  const source = await testImage();
  const originalFetch = globalThis.fetch;
  const previousConcurrency = process.env.IMAGE_API_CONCURRENCY;
  process.env.IMAGE_API_CONCURRENCY = '2';
  let active = 0;
  let maxActive = 0;
  const prompts: string[] = [];
  const imageParts: Blob[] = [];

  globalThis.fetch = async (_url, init) => {
    const form = init?.body as FormData;
    const prompt = String(form.get('prompt'));
    const image = form.get('image[]');
    assert.ok(image instanceof Blob);
    imageParts.push(image);
    prompts.push(prompt);
    active++;
    maxActive = Math.max(maxActive, active);
    await new Promise(resolve => setTimeout(resolve, 15));
    active--;
    if (prompt.includes('艺术柔和感')) return Response.json({ error: { message: 'provider rejected this image' } }, { status: 500 });
    return Response.json({ data: [{ b64_json: source.toString('base64') }] });
  };

  try {
    const results = await generateResults({ image: source, filters, strategies: buildOutfitStrategies(filters) }, { apiKey: 'test-key', imageField: 'image[]' });
    assert.equal(results.length, 4);
    assert.equal(results.filter(result => result.imageUrl).length, 3);
    assert.ok(results.some(result => result.error?.includes('provider rejected')));
    assert.equal(new Set(prompts).size, 4);
    assert.equal(imageParts.length, 4);
    assert.ok(imageParts.every(image => image.size > 0));
    assert.equal(maxActive, 2);
    assert.equal(results[0].style, filters.style);
    assert.equal(results[0].scene, filters.scene);
  } finally {
    globalThis.fetch = originalFetch;
    if (previousConcurrency === undefined) delete process.env.IMAGE_API_CONCURRENCY;
    else process.env.IMAGE_API_CONCURRENCY = previousConcurrency;
  }
});

test('rejects an undecodable upload before contacting an image provider', async () => {
  await assert.rejects(prepareReference(Buffer.from('not a picture')), /图片文件无法读取/);
});

test('downloads trusted image URLs on the server and returns browser-ready image data', async () => {
  const source = await testImage();
  const originalFetch = globalThis.fetch;
  const requestedUrls: string[] = [];
  globalThis.fetch = async (input) => {
    const url = String(input);
    requestedUrls.push(url);
    if (url.endsWith('/images/edits')) return Response.json({ data: [{ url: 'https://assets.example/look.png' }] });
    return new Response(new Uint8Array(source), { headers: { 'content-type': 'image/png', 'content-length': String(source.length) } });
  };
  try {
    const strategy = buildOutfitStrategies(filters)[0];
    const [result] = await generateResults({ image: source, filters, strategies: [strategy] }, { apiKey: 'test-key', imageField: 'image[]', imageUrlHosts: 'assets.example' });
    assert.equal(result.imageUrl, `data:image/png;base64,${source.toString('base64')}`);
    assert.deepEqual(requestedUrls, ['https://api.openai.com/v1/images/edits', 'https://assets.example/look.png']);
  } finally { globalThis.fetch = originalFetch; }
});

test('rejects corrupt, undersized and blank provider images before marking them successful', async () => {
  const source = await testImage();
  const originalFetch = globalThis.fetch;
  const tooSmall = await sharp(source).resize(32,48).png().toBuffer();
  const blank = await sharp({ create: {width:320,height:480,channels:3,background:'#7969cf'} }).png().toBuffer();
  try {
    for (const invalid of [Buffer.from('not an image'),tooSmall,blank]) {
      globalThis.fetch = async () => Response.json({data:[{b64_json:invalid.toString('base64')}]});
      await assert.rejects(generateImage(source,filters,buildOutfitStrategies(filters)[0],{apiKey:'test'}),error => error instanceof ProviderError && error.code === 'INVALID_OUTPUT');
    }
  } finally { globalThis.fetch = originalFetch; }
});
