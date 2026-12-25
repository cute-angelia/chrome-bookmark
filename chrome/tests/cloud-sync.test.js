import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { IDBFactory } from 'fake-indexeddb';
import { dataUrlToBytes, sha256Hex, compressScreenshotToWebP } from '../src/services/imageCompressor.js';
import {
  isAllowedExternalOrigin,
  exchangeCloudAuthCode,
  cloudFetch,
  getCloudSession,
  redeemCloudCode
} from '../src/services/sync/cloudAuth.js';
import {
  ensureSyncId,
  enqueueBookmarkChange,
  getPendingSyncQueue,
  clearSyncedItems,
  getSyncCursor,
  setSyncCursor,
  resetSyncState
} from '../src/services/sync/syncQueue.js';
import { OfficialCloudAdapter } from '../src/services/sync/adapters.js';

const TINY_PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const originalFetch = globalThis.fetch;

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
});

afterEach(() => {
  globalThis.fetch = originalFetch;
  delete globalThis.chrome;
});

test('imageCompressor parses data URL, hashes bytes with sha256, and falls back cleanly in Node', async () => {
  const parsed = dataUrlToBytes(TINY_PNG);
  assert.ok(parsed);
  assert.equal(parsed.contentType, 'image/png');
  assert.ok(parsed.bytes.length > 0);
  assert.equal(dataUrlToBytes('not-a-data-url'), null);

  const hash = await sha256Hex(parsed.bytes);
  assert.match(hash, /^[a-f0-9]{64}$/);

  const compressed = await compressScreenshotToWebP(TINY_PNG);
  assert.ok(compressed);
  assert.equal(compressed.sha256, hash);
  assert.equal(compressed.sizeBytes, parsed.bytes.length);
  assert.equal(compressed.contentType, 'image/png');
});

test('isAllowedExternalOrigin strictly allows only HTTPS cutbookmark.com domains', () => {
  assert.equal(isAllowedExternalOrigin('https://cutbookmark.com/ext-auth'), true);
  assert.equal(isAllowedExternalOrigin('https://app.cutbookmark.com/login'), true);
  assert.equal(isAllowedExternalOrigin('http://cutbookmark.com/ext-auth'), false);
  assert.equal(isAllowedExternalOrigin('https://evil-cutbookmark.com/'), false);
  assert.equal(isAllowedExternalOrigin('https://cutbookmark.com.evil.test/'), false);
  assert.equal(isAllowedExternalOrigin('not-a-url'), false);
});

test('cloudAuth exchanges auth code, auto-refreshes token on 401, and redeems code', async () => {
  let refreshed = false;
  const calls = [];
  globalThis.fetch = async (url, options = {}) => {
    calls.push({ url, method: options.method, auth: options.headers?.Authorization, body: options.body });
    if (url.endsWith('/v2/auth/exchange')) {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          accessToken: 'expired-access',
          refreshToken: 'refresh-1',
          expiresIn: 3600,
          user: { id: 'u1', email: 'pro@cutbookmark.com' },
          subscription: { planStatus: 'trialing', planCode: 'trial', canWrite: true }
        })
      };
    }
    if (url.endsWith('/v2/me') && options.headers?.Authorization === 'Bearer expired-access') {
      return { ok: false, status: 401, json: async () => ({ code: 'UNAUTHORIZED', message: 'expired' }) };
    }
    if (url.endsWith('/v2/auth/refresh')) {
      refreshed = true;
      return {
        ok: true,
        status: 200,
        json: async () => ({
          accessToken: 'fresh-access',
          refreshToken: 'refresh-2',
          expiresIn: 3600,
          subscription: { planStatus: 'trialing', planCode: 'trial', canWrite: true }
        })
      };
    }
    if (url.endsWith('/v2/me') && options.headers?.Authorization === 'Bearer fresh-access') {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          user: { id: 'u1', email: 'pro@cutbookmark.com' },
          subscription: { planStatus: 'trialing', planCode: 'trial', canWrite: true }
        })
      };
    }
    if (url.endsWith('/v2/billing/redeem')) {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          subscription: { planStatus: 'active', planCode: 'yearly', canWrite: true }
        })
      };
    }
    throw new Error(`Unexpected fetch: ${url}`);
  };

  const session = await exchangeCloudAuthCode('one-time-code', { apiBase: 'https://api.cutbookmark.com' });
  assert.equal(session.accessToken, 'expired-access');

  const me = await cloudFetch('/v2/me');
  assert.equal(refreshed, true);
  assert.equal(me.user.email, 'pro@cutbookmark.com');
  assert.equal((await getCloudSession()).refreshToken, 'refresh-2');

  const updatedSub = await redeemCloudCode('CB-YEAR-0001');
  assert.equal(updatedSub.planCode, 'yearly');
  assert.equal((await getCloudSession()).subscription.planCode, 'yearly');
});

test('syncQueue deduplicates edits by syncId, stores tombstones, tracks cursor, and resets cleanly', async () => {
  const bm = { url: 'https://example.com', title: 'First', tags: ['a'] };
  const id = ensureSyncId(bm);
  assert.ok(id);

  await enqueueBookmarkChange(bm);
  bm.title = 'Second';
  bm.notes = 'updated note';
  await enqueueBookmarkChange(bm);

  const q1 = await getPendingSyncQueue();
  assert.equal(q1.bookmarks.length, 1);
  assert.equal(q1.bookmarks[0].title, 'Second');
  assert.equal(q1.bookmarks[0].notes, 'updated note');

  const delAt = Date.now();
  await enqueueBookmarkChange(bm, { deletedAt: delAt });
  const q2 = await getPendingSyncQueue();
  assert.equal(q2.bookmarks[0].deletedAt, delAt);

  await clearSyncedItems([id], []);
  assert.equal((await getPendingSyncQueue()).bookmarks.length, 0);

  await setSyncCursor(123456);
  assert.equal(await getSyncCursor(), 123456);

  await enqueueBookmarkChange(bm);
  await resetSyncState();
  assert.equal((await getPendingSyncQueue()).bookmarks.length, 0);
  assert.equal(await getSyncCursor(), 0);
});

test('OfficialCloudAdapter uploads via R2 presign PUT, keeps queue on 402, and pulls tombstones', async () => {
  let putUploaded = false;
  let pushShouldReturn402 = true;
  let lastPushBody = null;

  globalThis.fetch = async (url, options = {}) => {
    if (url.endsWith('/v2/auth/exchange')) {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          accessToken: 'cloud-token',
          refreshToken: 'cloud-refresh',
          expiresIn: 3600,
          user: { id: 'u1', email: 'user@cutbookmark.com' },
          subscription: { planStatus: 'active', planCode: 'yearly', canWrite: true }
        })
      };
    }
    if (url.endsWith('/v2/media/presign')) {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          exists: false,
          key: 'u1/mockhash.png',
          uploadUrl: 'https://r2.upload.test/presigned-put'
        })
      };
    }
    if (url === 'https://r2.upload.test/presigned-put' && options.method === 'PUT') {
      putUploaded = options.body instanceof Uint8Array && options.body.length > 0;
      return { ok: true, status: 200 };
    }
    if (url.endsWith('/v2/sync/push')) {
      lastPushBody = JSON.parse(options.body);
      if (pushShouldReturn402) {
        return {
          ok: false,
          status: 402,
          json: async () => ({ code: 'PAYMENT_REQUIRED', message: 'expired' })
        };
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({ bookmarks: lastPushBody.bookmarks, folders: [], serverTime: Date.now() })
      };
    }
    if (url.endsWith('/v2/sync/pull')) {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          bookmarks: [
            { syncId: 'remote-1', url: 'https://cloud.test', title: 'Cloud Item', tags: ['pro'], notes: 'hi', screenshotKey: 'u1/mockhash.png', updatedAt: 1000, deletedAt: null },
            { syncId: 'remote-del', url: 'https://deleted.test', title: 'Gone', updatedAt: 1100, deletedAt: 1100 }
          ],
          folders: [],
          nextCursor: 1100,
          hasMore: false
        })
      };
    }
    throw new Error(`Unexpected fetch: ${url}`);
  };

  await exchangeCloudAuthCode('code-1', { apiBase: 'https://api.cutbookmark.com' });
  await enqueueBookmarkChange({
    syncId: 'local-1',
    url: 'https://local.test',
    title: 'Local',
    screenshot: TINY_PNG
  });

  // 1. 402 retains queue, still allows read-only pull
  const expiredSync = await OfficialCloudAdapter.syncAll();
  assert.equal(putUploaded, true);
  assert.equal(expiredSync.paymentRequired, true);
  assert.equal(expiredSync.pushed, 0);
  assert.equal(lastPushBody.bookmarks[0].screenshotKey, 'u1/mockhash.png');
  assert.equal('screenshot' in lastPushBody.bookmarks[0], false);
  assert.equal((await getPendingSyncQueue()).bookmarks.length, 1);
  assert.equal(expiredSync.bookmarks.length, 1);
  assert.equal(expiredSync.bookmarks[0].screenshot, 'https://media.cutbookmark.com/u1/mockhash.png');
  assert.deepEqual(expiredSync.deletedSyncIds, ['remote-del']);
  assert.equal(await getSyncCursor(), 1100);

  // 2. After renewal, push succeeds and clears queue
  pushShouldReturn402 = false;
  const okPush = await OfficialCloudAdapter.pushQueue();
  assert.equal(okPush.paymentRequired, false);
  assert.equal(okPush.pushed, 1);
  assert.equal((await getPendingSyncQueue()).bookmarks.length, 0);
});
