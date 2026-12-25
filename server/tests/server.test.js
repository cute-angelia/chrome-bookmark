import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createServerApp } from '../src/app.js';

let app;
let baseUrl;
let tempDir;
let token;

const TINY_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64'
);
const TINY_PNG_DATA_URL = `data:image/png;base64,${TINY_PNG.toString('base64')}`;

before(async () => {
  tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cutbookmark-server-test-'));
  app = createServerApp({
    dataDir: tempDir,
    adminUsername: 'tester',
    adminPassword: 'secret-password',
    authSecret: 'unit-test-secret'
  });
  await new Promise((resolve) => app.server.listen(0, '127.0.0.1', resolve));
  const { port } = app.server.address();
  baseUrl = `http://127.0.0.1:${port}`;
});

after(async () => {
  if (app) await app.close();
  if (tempDir && fs.existsSync(tempDir)) {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});

test('health endpoint returns ok', async () => {
  const res = await fetch(`${baseUrl}/health`);
  assert.equal(res.status, 200);
  const json = await res.json();
  assert.equal(json.code, 0);
  assert.equal(json.data.status, 'ok');
});

test('protected endpoints reject unauthorized requests with 401', async () => {
  const res = await fetch(`${baseUrl}/api/bookmarks`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ page: 1 })
  });
  assert.equal(res.status, 401);
  const json = await res.json();
  assert.equal(json.code, -999);
});

test('login issues token and rejects wrong password', async () => {
  const bad = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'tester', password: 'wrong' })
  });
  assert.equal(bad.status, 401);

  const ok = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'tester', password: 'secret-password' })
  });
  assert.equal(ok.status, 200);
  const json = await ok.json();
  assert.equal(json.code, 0);
  assert.ok(json.data.token);
  token = json.data.token;
});

test('add bookmark with base64 screenshot, read media, paginate, search, and delete', async () => {
  // 1. Add first bookmark with image
  const add1 = await fetch(`${baseUrl}/api/bookmarks/add`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({
      url: 'https://example.com/one',
      title: 'Example One',
      tags: 'dev,news',
      imgbase64: TINY_PNG_DATA_URL
    })
  });
  assert.equal(add1.status, 200);
  const add1Json = await add1.json();
  assert.equal(add1Json.code, 0);
  assert.match(add1Json.data.imageURL, /^\/media\/[a-f0-9]+\.png$/);

  // 2. Verify media bytes match
  const mediaRes = await fetch(`${baseUrl}${add1Json.data.imageURL}`);
  assert.equal(mediaRes.status, 200);
  assert.equal(mediaRes.headers.get('content-type'), 'image/png');
  const mediaBuf = Buffer.from(await mediaRes.arrayBuffer());
  assert.deepEqual(mediaBuf, TINY_PNG);

  // 3. Add second bookmark for pagination
  const add2 = await fetch(`${baseUrl}/api/bookmarks/add`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({
      url: 'https://vue.example.com/docs',
      title: 'Vue Docs',
      tags: 'vue,frontend'
    })
  });
  assert.equal(add2.status, 200);

  // 4. Paginate (limit = 1)
  const listRes = await fetch(`${baseUrl}/api/bookmarks`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ page: 1, limit: 1 })
  });
  assert.equal(listRes.status, 200);
  const listJson = await listRes.json();
  assert.equal(listJson.data.total, 2);
  assert.equal(listJson.data.maxPage, 2);
  assert.equal(listJson.data.bookmarks.length, 1);
  assert.equal(listJson.data.bookmarks[0].title, 'Vue Docs');

  // 5. Search by keyword
  const searchRes = await fetch(`${baseUrl}/api/bookmarks`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ keyword: 'One', page: 1 })
  });
  const searchJson = await searchRes.json();
  assert.equal(searchJson.data.total, 1);
  assert.equal(searchJson.data.bookmarks[0].url, 'https://example.com/one');
  assert.deepEqual(searchJson.data.bookmarks[0].tags_detail, [{ name: 'dev' }, { name: 'news' }]);

  // 6. Delete by URL and verify media cleaned up
  const delRes = await fetch(`${baseUrl}/api/bookmarks/deleteUrl`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ url: 'https://example.com/one' })
  });
  assert.equal(delRes.status, 200);
  const afterDelMedia = await fetch(`${baseUrl}${add1Json.data.imageURL}`);
  assert.equal(afterDelMedia.status, 404);

  const afterDelList = await fetch(`${baseUrl}/api/bookmarks`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ page: 1 })
  });
  const afterDelJson = await afterDelList.json();
  assert.equal(afterDelJson.data.total, 1);
});
