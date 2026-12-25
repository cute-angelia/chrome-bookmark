import {
  getServerConfig,
  fetchRemoteBookmarkUpdates,
  remoteAddBookmark,
  remoteDeleteBookmark
} from '../remoteApi.js';
import { compressScreenshotToWebP } from '../imageCompressor.js';
import {
  DEFAULT_CLOUD_API_BASE,
  DEFAULT_CLOUD_MEDIA_BASE,
  getCloudSession,
  getActiveServiceType,
  cloudFetch
} from './cloudAuth.js';
import {
  getPendingSyncQueue,
  clearSyncedItems,
  getSyncCursor,
  setSyncCursor
} from './syncQueue.js';

export const SelfHostedAdapter = {
  mode: 'selfhosted',
  async isConfigured() {
    const config = await getServerConfig();
    return !!(config.server && config.token);
  },
  async pull(cached = []) {
    const config = await getServerConfig();
    return fetchRemoteBookmarkUpdates(config, cached);
  },
  async pushBookmark(payload) {
    return remoteAddBookmark(payload);
  },
  async deleteBookmark(url) {
    return remoteDeleteBookmark(url);
  }
};

export const OfficialCloudAdapter = {
  mode: 'cloud',
  async isConfigured() {
    const session = await getCloudSession();
    return !!(session?.accessToken || session?.refreshToken);
  },
  async pushQueue() {
    const queue = await getPendingSyncQueue();
    if (queue.bookmarks.length === 0 && queue.folders.length === 0) {
      return { pushed: 0, paymentRequired: false };
    }

    const preparedBookmarks = [];
    for (const item of queue.bookmarks) {
      let screenshotHash = item.screenshotHash || null;
      let screenshotKey = item.screenshotKey || null;

      if (!item.deletedAt && item.screenshot && item.screenshot.startsWith('data:image/')) {
        try {
          const compressed = await compressScreenshotToWebP(item.screenshot);
          if (compressed) {
            const presign = await cloudFetch('/v2/media/presign', {
              method: 'POST',
              body: {
                sha256: compressed.sha256,
                sizeBytes: compressed.sizeBytes,
                contentType: compressed.contentType
              }
            });
            if (presign?.exists) {
              screenshotHash = compressed.sha256;
              screenshotKey = presign.key;
            } else if (presign?.uploadUrl) {
              const uploadRes = await fetch(presign.uploadUrl, {
                method: 'PUT',
                headers: { 'Content-Type': compressed.contentType },
                body: compressed.bytes
              });
              if (uploadRes.ok) {
                if (presign.confirmRequired) {
                  await cloudFetch('/v2/media/confirm', {
                    method: 'POST',
                    body: {
                      key: presign.key,
                      sha256: compressed.sha256,
                      contentType: compressed.contentType
                    }
                  });
                }
                screenshotHash = compressed.sha256;
                screenshotKey = presign.key;
              }
            }
          }
        } catch (err) {
          if (err?.status === 402 || err?.code === 'PAYMENT_REQUIRED') {
            return { pushed: 0, paymentRequired: true };
          }
          // 单个媒体上传失败不阻断书签元数据同步
        }
      }

      preparedBookmarks.push({
        syncId: item.syncId,
        url: item.url,
        normUrl: item.normUrl,
        title: item.title,
        domain: item.domain,
        folderSyncId: item.folderSyncId,
        tags: item.tags,
        notes: item.notes,
        pinned: item.pinned,
        visits: item.visits,
        lastVisited: item.lastVisited,
        screenshotHash,
        screenshotKey,
        createdAt: item.createdAt,
        updatedAt: item.updatedAt,
        deletedAt: item.deletedAt
      });
    }

    try {
      await cloudFetch('/v2/sync/push', {
        method: 'POST',
        body: {
          folders: queue.folders,
          bookmarks: preparedBookmarks
        }
      });
      await clearSyncedItems(
        queue.bookmarks.map((b) => b.syncId),
        queue.folders.map((f) => f.syncId)
      );
      return {
        pushed: queue.bookmarks.length + queue.folders.length,
        paymentRequired: false
      };
    } catch (err) {
      if (err?.status === 402 || err?.code === 'PAYMENT_REQUIRED') {
        // 到期保留本地队列不丢失
        return { pushed: 0, paymentRequired: true };
      }
      throw err;
    }
  },
  async pull() {
    const session = await getCloudSession();
    const apiBase = (session?.apiBase || DEFAULT_CLOUD_API_BASE).replace(/\/+$/, '');
    const mediaBase = (session?.mediaBase || DEFAULT_CLOUD_MEDIA_BASE).replace(/\/+$/, '');

    let cursor = await getSyncCursor();
    const allBookmarks = [];
    const deletedSyncIds = [];
    const allFolders = [];

    let hasMore = true;
    while (hasMore) {
      const data = await cloudFetch('/v2/sync/pull', {
        method: 'POST',
        body: { cursor, limit: 200 }
      });
      const rows = Array.isArray(data.bookmarks) ? data.bookmarks : [];
      for (const b of rows) {
        if (b.deletedAt) {
          deletedSyncIds.push(b.syncId);
        } else {
          allBookmarks.push({
            id: `cloud:${b.syncId}`,
            syncId: b.syncId,
            source: 'remote',
            isRemote: true,
            server: apiBase,
            url: b.url,
            title: b.title || b.url,
            domain: b.domain || '',
            folder: '官方云端',
            folderId: `remote:${apiBase}`,
            remoteFolderId: `remote:${apiBase}`,
            folderSyncId: b.folderSyncId || null,
            ancestorIds: [`remote:${apiBase}`],
            tags: Array.isArray(b.tags) ? b.tags : [],
            notes: b.notes || '',
            pinned: !!b.pinned,
            visits: Number(b.visits || 0),
            lastVisited: b.lastVisited ?? undefined,
            screenshot: b.screenshotKey ? `${mediaBase}/${b.screenshotKey}` : '',
            screenshotHash: b.screenshotHash || null,
            screenshotKey: b.screenshotKey || null,
            dateAdded: b.createdAt || b.updatedAt || Date.now(),
            updatedAt: b.updatedAt || Date.now()
          });
        }
      }
      if (Array.isArray(data.folders)) {
        allFolders.push(...data.folders);
      }
      if (typeof data.nextCursor === 'number' && data.nextCursor > cursor) {
        cursor = data.nextCursor;
      }
      hasMore = !!data.hasMore;
    }

    await setSyncCursor(cursor);
    return { bookmarks: allBookmarks, deletedSyncIds, folders: allFolders, cursor };
  },
  async syncAll() {
    const pushResult = await this.pushQueue();
    const pullResult = await this.pull();
    return {
      ...pullResult,
      pushed: pushResult.pushed,
      paymentRequired: pushResult.paymentRequired
    };
  }
};

export async function getActiveSyncAdapter() {
  const mode = await getActiveServiceType();
  return mode === 'cloud' ? OfficialCloudAdapter : SelfHostedAdapter;
}
