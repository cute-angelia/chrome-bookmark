<template>
  <div
    v-if="visible"
    class="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4"
    @click.self="close"
  >
    <div class="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl border border-slate-200 space-y-4">
      <!-- Modal Header -->
      <div class="flex items-center justify-between pb-3 border-b border-slate-100">
        <div class="flex items-center space-x-2">
          <div class="w-8 h-8 rounded-xl bg-indigo-600 text-white flex items-center justify-center shadow-xs">
            <component :is="activeTab === 'cloud' ? Cloud : Server" class="w-4 h-4" />
          </div>
          <div>
            <h3 class="text-sm font-bold text-slate-900">服务连接与会员设置</h3>
            <p class="text-[10px] text-slate-400">官方云端 Pro 同步或自建后端接入</p>
          </div>
        </div>
        <button @click="close" class="text-slate-400 hover:text-slate-600 p-1 cursor-pointer">
          <X class="w-5 h-5" />
        </button>
      </div>

      <!-- Segment Tabs -->
      <div class="grid grid-cols-2 p-1 bg-slate-100 rounded-2xl text-xs font-semibold text-slate-600">
        <button
          @click="selectTab('cloud')"
          class="py-1.5 rounded-xl transition cursor-pointer flex items-center justify-center space-x-1.5"
          :class="activeTab === 'cloud' ? 'bg-white text-indigo-700 shadow-2xs font-bold' : 'hover:text-slate-900'"
        >
          <Sparkles class="w-3.5 h-3.5 text-amber-500" />
          <span>官方云端 (Pro)</span>
        </button>
        <button
          @click="selectTab('selfhosted')"
          class="py-1.5 rounded-xl transition cursor-pointer flex items-center justify-center space-x-1.5"
          :class="activeTab === 'selfhosted' ? 'bg-white text-indigo-700 shadow-2xs font-bold' : 'hover:text-slate-900'"
        >
          <Server class="w-3.5 h-3.5 text-slate-400" />
          <span>自建服务器</span>
        </button>
      </div>

      <!-- Tab 1: 官方云端 Pro -->
      <div v-if="activeTab === 'cloud'" class="space-y-3.5 text-xs">
        <!-- 未登录态 -->
        <template v-if="!isCloudLoggedIn">
          <div class="p-3.5 rounded-2xl bg-gradient-to-br from-indigo-50/80 via-white to-amber-50/50 border border-indigo-100 space-y-2">
            <div class="flex items-center justify-between">
              <span class="font-bold text-slate-800 flex items-center space-x-1">
                <span>CutBookmark Cloud Pro</span>
                <span class="text-[10px] bg-amber-100 text-amber-800 px-1.5 py-0.2 rounded-full font-mono">PRO</span>
              </span>
              <span class="text-[10px] text-indigo-600 font-medium">14 天免费试用</span>
            </div>

            <div class="grid grid-cols-1 gap-1.5 pt-1 text-[11px] text-slate-600">
              <div class="flex items-center space-x-2">
                <Check class="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                <span>多设备增量同步（含笔记、目录树、访问统计与回收站）</span>
              </div>
              <div class="flex items-center space-x-2">
                <Check class="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                <span>5GB 云端 WebP 快照存储与内容去重加速</span>
              </div>
              <div class="flex items-center space-x-2">
                <Check class="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                <span>独立 Web 网页端控制台（手机平板免插件查阅）</span>
              </div>
            </div>
          </div>

          <div class="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 space-y-3">
            <button
              @click="openCloudLogin"
              class="w-full py-2 px-3 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-semibold flex items-center justify-center space-x-1.5 shadow-2xs transition cursor-pointer"
            >
              <span>前往官网登录（含 14 天试用）</span>
              <ExternalLink class="w-3.5 h-3.5" />
            </button>

            <div class="pt-2 border-t border-slate-200/70 space-y-1.5">
              <label class="block text-[11px] font-semibold text-slate-600">或粘贴一次性登录码（Auth Code）</label>
              <div class="flex items-center space-x-1.5">
                <input
                  v-model="authCodeInput"
                  type="text"
                  placeholder="粘贴官网生成的登录码…"
                  class="flex-1 px-3 py-1.5 bg-white border border-slate-200 rounded-xl text-slate-800 focus:outline-none focus:ring-1 focus:ring-indigo-500 font-mono text-xs"
                  @keydown.enter.prevent="handleExchangeCode"
                />
                <button
                  @click="handleExchangeCode"
                  :disabled="!authCodeInput.trim() || cloudLoading"
                  class="px-3.5 py-1.5 bg-slate-800 hover:bg-slate-900 disabled:opacity-40 text-white rounded-xl text-xs font-semibold transition cursor-pointer"
                >
                  {{ cloudLoading ? '连接中…' : '连接' }}
                </button>
              </div>
            </div>
          </div>
        </template>

        <!-- 已登录态 -->
        <template v-else>
          <div
            class="p-3.5 rounded-2xl border space-y-2.5"
            :class="cloudSubscription?.canWrite
              ? 'bg-emerald-50/70 border-emerald-200 text-emerald-950'
              : 'bg-rose-50/70 border-rose-200 text-rose-950'"
          >
            <div class="flex items-center justify-between gap-2">
              <div class="flex items-center space-x-2 min-w-0">
                <span
                  class="w-2.5 h-2.5 rounded-full shrink-0"
                  :class="cloudSubscription?.canWrite ? 'bg-emerald-500 animate-pulse' : 'bg-rose-500'"
                />
                <span class="font-bold truncate">{{ cloudSession?.user?.email || '已连接官方云端' }}</span>
              </div>
              <span
                class="shrink-0 text-[10px] font-bold px-2 py-0.5 rounded-full"
                :class="cloudSubscription?.canWrite ? 'bg-emerald-100 text-emerald-700' : 'bg-rose-100 text-rose-700'"
              >
                {{ subscriptionBadgeText }}
              </span>
            </div>

            <div class="space-y-1">
              <div class="flex items-center justify-between text-[11px] opacity-80">
                <span>云端快照空间</span>
                <span class="font-mono">{{ formatBytes(cloudSubscription?.usedStorageBytes || 0) }} / {{ formatBytes(cloudSubscription?.storageLimitBytes || 5368709120) }}</span>
              </div>
              <div class="w-full h-1.5 bg-white/80 rounded-full overflow-hidden">
                <div
                  class="h-full rounded-full transition-all"
                  :class="cloudSubscription?.canWrite ? 'bg-emerald-500' : 'bg-rose-500'"
                  :style="{ width: `${storagePercent}%` }"
                />
              </div>
            </div>

            <p v-if="!cloudSubscription?.canWrite" class="text-[11px] text-rose-700 font-medium">
              试用或订阅已到期，当前仅支持只读拉取与导出。续费或兑换激活码后即可恢复同步。
            </p>
          </div>

          <div class="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 space-y-2">
            <div class="flex items-center justify-between">
              <label class="text-[11px] font-semibold text-slate-600">兑换码激活 / 续费</label>
              <button
                @click="refreshCloudAccount"
                :disabled="cloudLoading"
                class="text-[11px] text-indigo-600 hover:underline cursor-pointer disabled:opacity-50"
              >
                刷新状态
              </button>
            </div>
            <div class="flex items-center space-x-1.5">
              <div class="relative flex-1">
                <Key class="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2" />
                <input
                  v-model="redeemCodeInput"
                  type="text"
                  placeholder="CB-XXXX-XXXX"
                  class="w-full pl-8 pr-2 py-1.5 bg-white border border-slate-200 rounded-xl text-slate-800 focus:outline-none focus:ring-1 focus:ring-indigo-500 font-mono text-xs"
                  @keydown.enter.prevent="handleRedeemCode"
                />
              </div>
              <button
                @click="handleRedeemCode"
                :disabled="!redeemCodeInput.trim() || cloudLoading"
                class="px-3.5 py-1.5 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-40 text-white rounded-xl text-xs font-semibold transition cursor-pointer"
              >
                兑换
              </button>
            </div>
          </div>
        </template>
      </div>

      <!-- Tab 2: 自建服务器 (Self-Hosted) -->
      <div v-else class="space-y-3 text-xs">
        <!-- Connection Status Card -->
        <div
          class="p-3.5 rounded-2xl border flex items-center justify-between"
          :class="connected && activeTab === 'selfhosted' ? 'bg-emerald-50/70 border-emerald-200 text-emerald-900' : 'bg-slate-50 border-slate-200 text-slate-700'"
        >
          <div class="flex items-center space-x-2.5">
            <div
              class="w-3 h-3 rounded-full shrink-0"
              :class="connected && activeTab === 'selfhosted' ? 'bg-emerald-500 animate-pulse' : 'bg-slate-300'"
            />
            <div>
              <div class="text-xs font-bold">
                {{ isLoggedIn ? `已配置自建服务 (${config.username})` : '未连接自建服务' }}
              </div>
              <div class="text-[10px] font-mono text-slate-500 truncate max-w-[220px]">
                {{ config.server || '未配置' }}
              </div>
            </div>
          </div>

          <button
            v-if="isLoggedIn"
            @click="openLibraries"
            class="px-2.5 py-1 text-[11px] bg-white border border-emerald-300 text-emerald-700 hover:bg-emerald-100 rounded-lg flex items-center space-x-1 shadow-2xs transition cursor-pointer"
          >
            <ExternalLink class="w-3 h-3" />
            <span>访问远程库</span>
          </button>
        </div>

        <!-- Form Inputs -->
        <div class="space-y-3">
          <div>
            <label class="block font-semibold text-slate-700 mb-1">服务器 API 地址 (Server URL)</label>
            <input
              v-model="form.server"
              type="text"
              placeholder="https://your-bookmark-server.com"
              class="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500 font-mono text-xs"
            />
          </div>

          <div v-if="!isLoggedIn" class="space-y-3">
            <div>
              <label class="block font-semibold text-slate-700 mb-1">账号 (Username)</label>
              <input
                v-model="form.username"
                type="text"
                placeholder="请输入用户名..."
                class="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500 text-xs"
              />
            </div>

            <div>
              <label class="block font-semibold text-slate-700 mb-1">密码 (Password)</label>
              <input
                v-model="form.password"
                type="password"
                placeholder="请输入密码..."
                class="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500 text-xs"
              />
            </div>
          </div>

          <!-- Token Information if logged in -->
          <div v-else class="p-3 bg-slate-50 rounded-xl border border-slate-200 text-xs text-slate-600 space-y-1">
            <div class="flex items-center justify-between">
              <span class="text-slate-400">认证凭证 Token:</span>
              <span class="font-medium">{{ connected ? '已验证' : '尚未验证或已失效' }}</span>
            </div>
            <div class="text-[10px] text-slate-400 font-mono truncate">
              {{ config.token }}
            </div>
          </div>
        </div>
      </div>

      <!-- Actions -->
      <div class="pt-3 border-t border-slate-100 flex items-center justify-between">
        <button
          v-if="isCloudLoggedIn && activeTab === 'cloud'"
          @click="handleCloudLogout"
          class="px-3.5 py-1.5 bg-rose-50 hover:bg-rose-100 text-rose-600 rounded-xl text-xs font-semibold transition cursor-pointer"
        >
          退出官方云端
        </button>
        <button
          v-else-if="isLoggedIn && activeTab === 'selfhosted'"
          @click="handleLogout"
          class="px-3.5 py-1.5 bg-rose-50 hover:bg-rose-100 text-rose-600 rounded-xl text-xs font-semibold transition cursor-pointer"
        >
          退出自建登录
        </button>
        <span v-else class="text-[10px] text-slate-400">未连接时扩展默认纯本地离线运行</span>

        <div class="flex items-center space-x-2">
          <button
            @click="close"
            class="px-3.5 py-1.5 text-xs text-slate-600 hover:bg-slate-100 rounded-xl transition cursor-pointer"
          >
            关闭
          </button>
          <button
            v-if="activeTab === 'selfhosted' && !isLoggedIn"
            @click="handleLogin"
            :disabled="loggingIn"
            class="px-5 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-semibold shadow-sm shadow-indigo-200 transition cursor-pointer disabled:opacity-50"
          >
            {{ loggingIn ? '正在连接...' : '登录并连接' }}
          </button>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, watch, onMounted, onUnmounted } from 'vue';
import { Server, Cloud, Sparkles, Key, Check, X, ExternalLink } from 'lucide-vue-next';
import { getServerConfig, loginServer, logoutServer, openRemoteLibraries } from '../services/remoteApi.js';
import { ensureHostPermission } from '../services/bookmarkService.js';
import { showToast, isChromeExtension } from '../services/bookmarkStorage.js';
import {
  getCloudSession,
  clearCloudSession,
  getActiveServiceType,
  setActiveServiceType,
  exchangeCloudAuthCode,
  fetchCloudMe,
  redeemCloudCode
} from '../services/sync/cloudAuth.js';
import { resetSyncState } from '../services/sync/syncQueue.js';

const props = defineProps({
  visible: Boolean,
  connected: Boolean
});

const emit = defineEmits(['close', 'status-change']);

const activeTab = ref('cloud');
const authCodeInput = ref('');
const redeemCodeInput = ref('');
const cloudSession = ref(null);
const cloudLoading = ref(false);

const config = ref({
  server: '',
  username: '',
  token: ''
});

const form = ref({
  server: '',
  username: '',
  password: ''
});

const loggingIn = ref(false);

const isLoggedIn = computed(() => !!config.value.token);
const isCloudLoggedIn = computed(() => !!(cloudSession.value?.accessToken || cloudSession.value?.refreshToken));
const cloudSubscription = computed(() => cloudSession.value?.subscription || null);

const storagePercent = computed(() => {
  const used = Number(cloudSubscription.value?.usedStorageBytes || 0);
  const limit = Number(cloudSubscription.value?.storageLimitBytes || 5368709120);
  if (limit <= 0) return 0;
  return Math.min(100, Math.max(0, Math.round((used / limit) * 100)));
});

const subscriptionBadgeText = computed(() => {
  const sub = cloudSubscription.value;
  if (!sub) return '已登录';
  if (!sub.canWrite) return '已到期（仅只读）';
  if (sub.planCode === 'ltd') return 'Pro 终身版';
  if (sub.planStatus === 'trialing' && sub.trialEndsAt) {
    const daysLeft = Math.max(1, Math.ceil((sub.trialEndsAt - Date.now()) / 86400000));
    return `试用中 · 剩 ${daysLeft} 天`;
  }
  if (sub.currentPeriodEnd) {
    return `Pro · 至 ${new Date(sub.currentPeriodEnd).toLocaleDateString()}`;
  }
  return 'Pro 会员';
});

function formatBytes(bytes) {
  const n = Number(bytes || 0);
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} KB`;
  if (n < 1024 * 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(1)} MB`;
  return `${(n / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

async function selectTab(tab) {
  activeTab.value = tab;
  await setActiveServiceType(tab);
  emit('status-change', { ...config.value, serviceType: tab });
}

async function loadConfig() {
  const [c, session, mode] = await Promise.all([
    getServerConfig(),
    getCloudSession(),
    getActiveServiceType()
  ]);
  config.value = c;
  form.value.server = c.server || '';
  form.value.username = c.username || '';
  cloudSession.value = session;

  if (mode === 'cloud' || mode === 'selfhosted') {
    activeTab.value = mode;
  } else if (session?.accessToken) {
    activeTab.value = 'cloud';
  } else if (c.token || c.server) {
    activeTab.value = 'selfhosted';
  } else {
    activeTab.value = 'cloud';
  }
}

function onRuntimeMessage(message) {
  if (message?.type === 'CLOUD_SESSION_UPDATED') {
    loadConfig().then(() => {
      emit('status-change', { ...config.value, serviceType: 'cloud' });
    });
  }
}

watch(() => props.visible, (val) => {
  if (val) loadConfig();
});

onMounted(() => {
  loadConfig();
  if (isChromeExtension() && chrome.runtime?.onMessage) {
    chrome.runtime.onMessage.addListener(onRuntimeMessage);
  }
});

onUnmounted(() => {
  if (isChromeExtension() && chrome.runtime?.onMessage) {
    chrome.runtime.onMessage.removeListener(onRuntimeMessage);
  }
});

function openCloudLogin() {
  const extId = isChromeExtension() ? (chrome.runtime?.id || '') : '';
  const url = `https://cutbookmark.com/ext-auth${extId ? `?ext_id=${encodeURIComponent(extId)}` : ''}`;
  if (isChromeExtension() && chrome.tabs?.create) {
    chrome.tabs.create({ url });
  } else {
    window.open(url, '_blank');
  }
}

async function handleExchangeCode() {
  if (!authCodeInput.value.trim() || cloudLoading.value) return;
  cloudLoading.value = true;
  try {
    const session = await exchangeCloudAuthCode(authCodeInput.value.trim());
    cloudSession.value = session;
    authCodeInput.value = '';
    activeTab.value = 'cloud';
    emit('status-change', { ...config.value, serviceType: 'cloud' });
    showToast('官方云端登录成功！');
  } catch (err) {
    showToast(err.message || '登录码无效或已过期', 'error');
  } finally {
    cloudLoading.value = false;
  }
}

async function refreshCloudAccount() {
  if (cloudLoading.value) return;
  cloudLoading.value = true;
  try {
    const updated = await fetchCloudMe();
    if (updated) cloudSession.value = updated;
    showToast('已刷新云端账户状态');
  } catch (err) {
    showToast(err.message || '刷新失败', 'error');
  } finally {
    cloudLoading.value = false;
  }
}

async function handleRedeemCode() {
  if (!redeemCodeInput.value.trim() || cloudLoading.value) return;
  cloudLoading.value = true;
  try {
    const sub = await redeemCloudCode(redeemCodeInput.value.trim());
    if (cloudSession.value) {
      cloudSession.value = { ...cloudSession.value, subscription: sub };
    }
    redeemCodeInput.value = '';
    emit('status-change', { ...config.value, serviceType: 'cloud' });
    showToast('兑换成功，已激活云端 Pro 权益！');
  } catch (err) {
    showToast(err.message || '兑换码无效或已用尽', 'error');
  } finally {
    cloudLoading.value = false;
  }
}

async function handleCloudLogout() {
  await clearCloudSession();
  await resetSyncState();
  cloudSession.value = null;
  emit('status-change', { ...config.value, serviceType: 'cloud' });
  showToast('已退出官方云端');
}

async function handleLogin() {
  if (!form.value.server || !form.value.username || !form.value.password) {
    showToast('请完整填写服务器地址、账号和密码', 'warning');
    return;
  }
  loggingIn.value = true;
  try {
    await ensureHostPermission(form.value.server.trim());
    const updated = await loginServer(form.value.server, form.value.username, form.value.password);
    config.value = updated;
    await setActiveServiceType('selfhosted');
    emit('status-change', { ...updated, serviceType: 'selfhosted' });
    showToast('自建服务连接成功！');
  } catch (err) {
    showToast(err.message || '连接失败，请检查服务地址与密码', 'error');
  } finally {
    loggingIn.value = false;
  }
}

async function handleLogout() {
  const updated = await logoutServer();
  config.value = updated;
  form.value.password = '';
  emit('status-change', { ...updated, serviceType: 'selfhosted' });
  showToast('已退出自建服务');
}

function openLibraries() {
  openRemoteLibraries();
}

function close() {
  emit('close');
}
</script>
