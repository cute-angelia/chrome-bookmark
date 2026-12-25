import { isChromeExtension } from '../bookmarkStorage.js';
import { readIndexedRecords, updateIndexedRecord, deleteIndexedRecord } from '../indexedDb.js';

export const DEFAULT_CLOUD_API_BASE = 'https://api.cutbookmark.com';
export const DEFAULT_CLOUD_MEDIA_BASE = 'https://media.cutbookmark.com';
export const CLOUD_SESSION_KEY = 'cutbookmark_cloud_session_v2';
export const SERVICE_TYPE_KEY = 'cutbookmark_service_type';

async function readSetting(key) {
  if (isChromeExtension() && chrome.storage?.local) {
    return new Promise((resolve) => {
      chrome.storage.local.get([key], (res) => resolve(res?.[key] ?? null));
    });
  }
  try {
    const settings = await readIndexedRecords('settings');
    return settings.find((r) => r.id === key)?.value ?? null;
  } catch {
    return null;
  }
}

async function writeSetting(key, value) {
  if (isChromeExtension() && chrome.storage?.local) {
    return new Promise((resolve) => {
      chrome.storage.local.set({ [key]: value }, () => resolve(value));
    });
  }
  await updateIndexedRecord('settings', { id: key, value });
  return value;
}

async function removeSetting(key) {
  if (isChromeExtension() && chrome.storage?.local) {
    return new Promise((resolve) => {
      chrome.storage.local.remove([key], () => resolve());
    });
  }
  try {
    await deleteIndexedRecord('settings', key);
  } catch {
    // 忽略不存在记录
  }
}

export function isAllowedExternalOrigin(url) {
  if (!url || typeof url !== 'string') return false;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    return host === 'cutbookmark.com' || host.endsWith('.cutbookmark.com');
  } catch {
    return false;
  }
}

export async function getCloudSession() {
  const session = await readSetting(CLOUD_SESSION_KEY);
  if (!session || typeof session !== 'object') return null;
  return session;
}

export async function saveCloudSession(session) {
  return writeSetting(CLOUD_SESSION_KEY, session);
}

export async function clearCloudSession() {
  await removeSetting(CLOUD_SESSION_KEY);
}

export async function getActiveServiceType() {
  const saved = await readSetting(SERVICE_TYPE_KEY);
  if (saved === 'cloud' || saved === 'selfhosted') return saved;
  const session = await getCloudSession();
  return session?.accessToken || session?.refreshToken ? 'cloud' : 'selfhosted';
}

export async function setActiveServiceType(type) {
  const normalized = type === 'cloud' ? 'cloud' : 'selfhosted';
  return writeSetting(SERVICE_TYPE_KEY, normalized);
}

function normalizeApiBase(apiBase) {
  const raw = (apiBase || DEFAULT_CLOUD_API_BASE).trim();
  return raw.replace(/\/+$/, '');
}

async function parseErrorResponse(response) {
  let payload = null;
  try {
    payload = await response.json();
  } catch {
    // ignore non-json
  }
  const err = new Error(payload?.message || payload?.msg || `HTTP ${response.status}`);
  err.status = response.status;
  err.code = payload?.code || `HTTP_${response.status}`;
  return err;
}

export async function exchangeCloudAuthCode(code, { apiBase, deviceName = 'Chrome Extension' } = {}) {
  const trimmed = String(code || '').trim();
  if (!trimmed) throw new Error('登录码不能为空');
  const base = normalizeApiBase(apiBase);
  const response = await fetch(`${base}/v2/auth/exchange`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ code: trimmed, deviceName })
  });
  if (!response.ok) throw await parseErrorResponse(response);
  const data = await response.json();
  const session = {
    apiBase: base,
    mediaBase: DEFAULT_CLOUD_MEDIA_BASE,
    accessToken: data.accessToken,
    refreshToken: data.refreshToken,
    expiresAt: Date.now() + Number(data.expiresIn || 3600) * 1000,
    user: data.user || null,
    subscription: data.subscription || null
  };
  await saveCloudSession(session);
  await setActiveServiceType('cloud');
  return session;
}

export async function refreshCloudSession() {
  const current = await getCloudSession();
  if (!current?.refreshToken) {
    await clearCloudSession();
    const err = new Error('云端登录已失效，请重新登录');
    err.status = 401;
    err.code = 'UNAUTHORIZED';
    throw err;
  }
  const base = normalizeApiBase(current.apiBase);
  const response = await fetch(`${base}/v2/auth/refresh`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ refreshToken: current.refreshToken })
  });
  if (!response.ok) {
    if (response.status === 401) await clearCloudSession();
    throw await parseErrorResponse(response);
  }
  const data = await response.json();
  const updated = {
    ...current,
    apiBase: base,
    accessToken: data.accessToken,
    refreshToken: data.refreshToken || current.refreshToken,
    expiresAt: Date.now() + Number(data.expiresIn || 3600) * 1000,
    subscription: data.subscription ?? current.subscription
  };
  await saveCloudSession(updated);
  return updated;
}

export async function cloudFetch(pathname, { method = 'GET', body, retryOn401 = true } = {}) {
  let session = await getCloudSession();
  if (!session?.accessToken && !session?.refreshToken) {
    const err = new Error('尚未登录官方云端');
    err.status = 401;
    err.code = 'UNAUTHORIZED';
    throw err;
  }
  if (!session.accessToken && session.refreshToken) {
    session = await refreshCloudSession();
  }
  const base = normalizeApiBase(session.apiBase);
  const headers = { Authorization: `Bearer ${session.accessToken}` };
  if (body !== undefined) headers['Content-Type'] = 'application/json';

  const response = await fetch(`${base}${pathname}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
    signal: typeof AbortSignal !== 'undefined' && AbortSignal.timeout ? AbortSignal.timeout(20000) : undefined
  });

  if (response.status === 401 && retryOn401 && session.refreshToken) {
    const refreshed = await refreshCloudSession();
    const retryHeaders = { Authorization: `Bearer ${refreshed.accessToken}` };
    if (body !== undefined) retryHeaders['Content-Type'] = 'application/json';
    const retryRes = await fetch(`${base}${pathname}`, {
      method,
      headers: retryHeaders,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: typeof AbortSignal !== 'undefined' && AbortSignal.timeout ? AbortSignal.timeout(20000) : undefined
    });
    if (!retryRes.ok) throw await parseErrorResponse(retryRes);
    return retryRes.json();
  }

  if (!response.ok) throw await parseErrorResponse(response);
  return response.json();
}

export async function fetchCloudMe() {
  const data = await cloudFetch('/v2/me', { method: 'GET' });
  const current = await getCloudSession();
  if (!current) return null;
  const updated = {
    ...current,
    user: data.user ?? current.user,
    subscription: data.subscription ?? current.subscription
  };
  await saveCloudSession(updated);
  return updated;
}

export async function redeemCloudCode(code) {
  const trimmed = String(code || '').trim();
  if (!trimmed) throw new Error('请输入兑换码');
  const data = await cloudFetch('/v2/billing/redeem', {
    method: 'POST',
    body: { code: trimmed }
  });
  const current = await getCloudSession();
  if (current) {
    await saveCloudSession({
      ...current,
      subscription: data.subscription ?? current.subscription
    });
  }
  return data.subscription;
}
