import { testImage } from './fixtures';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer, type Server } from 'node:http';
import { once } from 'node:events';
import test from 'node:test';
import sharp from 'sharp';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { buildOutfitStrategies } from '../src/utils/promptBuilder';

async function listen(server: Server): Promise<number> {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  return address.port;
}

test('HTTP upload, validation and four independent image requests work together', async () => {
  const dataDir = await mkdtemp(path.join(os.tmpdir(), 'outfit-legacy-api-test-'));
  const source = await testImage();
  const filters = { itemType: '上衣' as const, style: '极简通勤' as const, scene: '上班' as const, season: '春秋' as const };
  const prompts: string[] = [];
  let partialFailure = false;
  const upstream = createServer(async (request, response) => {
    try {
      assert.equal(request.url, '/v1/images/edits');
      assert.equal(request.headers.authorization, 'Bearer test-only-key');
      const chunks: Buffer[] = [];
      for await (const chunk of request) chunks.push(Buffer.from(chunk));
      const parsed = new Request('http://localhost/images/edits', { method: 'POST', headers: { 'content-type': request.headers['content-type']! }, body: new Uint8Array(Buffer.concat(chunks)) });
      const body = await parsed.formData();
      const reference = body.get('image[]');
      assert.ok(reference instanceof Blob);
      assert.ok(reference.size > 0);
      const prompt = String(body.get('prompt'));
      prompts.push(prompt);
      response.setHeader('Content-Type', 'application/json');
      if (partialFailure && prompt.includes('艺术柔和感')) {
        response.writeHead(500).end(JSON.stringify({ error: { message: 'Test-only provider failure' } }));
      } else response.end(JSON.stringify({ data: [{ b64_json: source.toString('base64') }] }));
    } catch (error) {
      response.writeHead(500).end(JSON.stringify({ error: { message: String(error) } }));
    }
  });
  const upstreamPort = await listen(upstream);
  const reservation = createServer();
  const apiPort = await listen(reservation);
  await new Promise<void>(resolve => reservation.close(() => resolve()));
  const child = spawn(process.execPath, ['--import', 'tsx', 'server/index.ts'], {
    cwd: process.cwd(), stdio: 'pipe',
    env: { ...process.env, NODE_ENV: 'test', OUTFIT_DATA_DIR: dataDir, PORT: String(apiPort), IMAGE_API_KEY: 'test-only-key', IMAGE_API_BASE_URL: `http://127.0.0.1:${upstreamPort}/v1`, IMAGE_API_IMAGE_FIELD: 'image[]', IMAGE_API_CONCURRENCY: '2' },
  });
  let output = '';
  child.stdout.on('data', data => { output += data; });
  child.stderr.on('data', data => { output += data; });
  const endpoint = `http://127.0.0.1:${apiPort}`;
  function form() {
    const body = new FormData();
    body.set('image', new Blob([new Uint8Array(source)], { type: 'image/png' }), 'test-reference.png');
    for (const [key, value] of Object.entries(filters)) body.set(key, value);
    body.set('strategies', JSON.stringify(buildOutfitStrategies(filters)));
    return body;
  }
  try {
    let ready = false;
    for (let attempt = 0; attempt < 60; attempt++) {
      try { ready = (await fetch(`${endpoint}/api/health`)).ok; } catch { /* Wait for the local test process to start. */ }
      if (ready) break;
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    assert.ok(ready, output);
    const cors = await fetch(`${endpoint}/api/health`, { headers: { Origin: 'http://127.0.0.1:5173' } });
    assert.equal(cors.headers.get('access-control-allow-origin'), 'http://127.0.0.1:5173');
    const blockedCors = await fetch(`${endpoint}/api/health`, { method: 'OPTIONS', headers: { Origin: 'https://untrusted.example' } });
    assert.equal(blockedCors.status, 403);
    const missing = await fetch(`${endpoint}/api/outfit-generate`, { method: 'POST', body: new FormData() });
    assert.equal(missing.status, 400);
    assert.equal((await missing.json()).code, 'IMAGE_REQUIRED');
    const incomplete = form();
    incomplete.delete('season');
    const invalid = await fetch(`${endpoint}/api/outfit-generate`, { method: 'POST', body: incomplete });
    assert.equal(invalid.status, 400);
    assert.equal((await invalid.json()).code, 'FILTER_REQUIRED');
    assert.equal(prompts.length, 0);
    const success = await fetch(`${endpoint}/api/outfit-generate`, { method: 'POST', body: form() });
    assert.equal(success.status, 200);
    const payload = await success.json();
    assert.equal(payload.results.length, 4);
    assert.ok(payload.results.every((result: { imageUrl: string }) => result.imageUrl.startsWith('data:image/png;base64,')));
    assert.equal(new Set(prompts).size, 4);
    partialFailure = true;
    const partial = await fetch(`${endpoint}/api/outfit-generate`, { method: 'POST', body: form() });
    assert.equal(partial.status, 200);
    assert.equal((await partial.json()).results.filter((result: { imageUrl: string | null }) => result.imageUrl).length, 3);
    assert.equal(prompts.length, 8);
  } finally {
    child.kill('SIGTERM');
    if (child.exitCode === null) await once(child, 'exit');
    await new Promise<void>(resolve => upstream.close(() => resolve()));
    await rm(dataDir, { recursive: true, force: true });
  }
});
