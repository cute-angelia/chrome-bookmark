import { readIndexedRecords, updateIndexedRecord, deleteIndexedRecord } from '../indexedDb.js';
import { normalizeBookmarkUrl } from '../bookmarkLibrary.js';

const QUEUE_ID = 'cutbookmark_sync_queue_v2';
const CURSOR_ID = 'cutbookmark_sync_cursor_v2';

export function ensureSyncId(record) {
  if (!record) return '';
  if (record.syncId) return record.syncId;
  const generated = typeof crypto !== 'undefined' && crypto.randomUUID
    ? crypto.randomUUID()
    : `sync-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  record.syncId = generated;
  return generated;
}

export async function getPendingSyncQueue() {
  try {
    const settings = await readIndexedRecords('settings');
    const saved = settings.find((r) => r.id === QUEUE_ID)?.value;
    if (saved && Array.isArray(saved.bookmarks) && Array.isArray(saved.folders)) {
      return { bookmarks: saved.bookmarks, folders: saved.folders };
    }
  } catch {
    // 忽略读取异常
  }
  return { bookmarks: [], folders: [] };
}

async function saveSyncQueue(queue) {
  await updateIndexedRecord('settings', {
    id: QUEUE_ID,
    value: {
      bookmarks: queue.bookmarks || [],
      folders: queue.folders || []
    }
  });
}

export async function enqueueBookmarkChange(bookmark, { deletedAt = null } = {}) {
  if (!bookmark?.url) return null;
  const syncId = ensureSyncId(bookmark);
  const now = Date.now();
  const entry = {
    syncId,
    url: bookmark.url,
    normUrl: normalizeBookmarkUrl(bookmark.url) || bookmark.url,
    title: bookmark.title || bookmark.url,
    domain: bookmark.domain || '',
    folderSyncId: bookmark.folderSyncId || null,
    tags: Array.isArray(bookmark.tags) ? [...bookmark.tags] : [],
    notes: bookmark.notes || '',
    pinned: !!bookmark.pinned,
    visits: Number(bookmark.visits || 0),
    lastVisited: bookmark.lastVisited ?? null,
    screenshot: bookmark.screenshot || '',
    screenshotHash: bookmark.screenshotHash || null,
    screenshotKey: bookmark.screenshotKey || null,
    createdAt: Number(bookmark.dateAdded || bookmark.createdAt || now),
    updatedAt: now,
    deletedAt: deletedAt ?? null
  };

  const queue = await getPendingSyncQueue();
  const idx = queue.bookmarks.findIndex((item) => item.syncId === syncId);
  if (idx >= 0) {
    queue.bookmarks[idx] = entry;
  } else {
    queue.bookmarks.push(entry);
  }
  await saveSyncQueue(queue);
  return entry;
}

export async function enqueueFolderChange(folder, { deletedAt = null } = {}) {
  if (!folder?.name) return null;
  const syncId = ensureSyncId(folder);
  const now = Date.now();
  const entry = {
    syncId,
    name: folder.name,
    parentSyncId: folder.parentSyncId || null,
    sortOrder: Number(folder.sortOrder ?? folder.order ?? 0),
    updatedAt: now,
    deletedAt: deletedAt ?? null
  };

  const queue = await getPendingSyncQueue();
  const idx = queue.folders.findIndex((item) => item.syncId === syncId);
  if (idx >= 0) {
    queue.folders[idx] = entry;
  } else {
    queue.folders.push(entry);
  }
  await saveSyncQueue(queue);
  return entry;
}

export async function clearSyncedItems(bookmarkSyncIds = [], folderSyncIds = []) {
  const bmSet = new Set(bookmarkSyncIds);
  const folderSet = new Set(folderSyncIds);
  const queue = await getPendingSyncQueue();
  queue.bookmarks = queue.bookmarks.filter((item) => !bmSet.has(item.syncId));
  queue.folders = queue.folders.filter((item) => !folderSet.has(item.syncId));
  await saveSyncQueue(queue);
}

export async function getSyncCursor() {
  try {
    const settings = await readIndexedRecords('settings');
    const val = settings.find((r) => r.id === CURSOR_ID)?.value;
    return Number(val || 0);
  } catch {
    return 0;
  }
}

export async function setSyncCursor(cursor) {
  await updateIndexedRecord('settings', { id: CURSOR_ID, value: Number(cursor || 0) });
}

export async function resetSyncState() {
  try {
    await deleteIndexedRecord('settings', QUEUE_ID);
  } catch {
    // ignore
  }
  try {
    await deleteIndexedRecord('settings', CURSOR_ID);
  } catch {
    // ignore
  }
}
