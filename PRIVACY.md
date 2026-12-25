# Privacy Policy · 隐私政策

Last updated: 2026-12-25

## 中文说明

CutBookmark（截屏书签）采用**本地优先（Local-First）**架构，默认所有数据均仅保存在你的浏览器本地。

1. **本地离线存储（默认）**
   - 书签记录、网页快照、标签、笔记、访问计数及回收站数据仅存储在浏览器本地 `IndexedDB`（`cutbookmark`）中；
   - 扩展偏好设置与连接配置存储在本地 `chrome.storage.local` 中；
   - 未主动连接自建服务器或官方云端服务时，**没有任何书签、截图或浏览数据会离开你的设备**。

2. **权限用途与按需授权**
   - `bookmarks`：用于读取、创建、修改、移动和删除 Chrome 原生书签；
   - `tabs` / `activeTab`：用于在用户打开弹窗或触发截图时读取标题/URL 并捕获当前可视区域，以及在后台对比 URL 是否已收藏以点亮扩展图标、记录本地访问次数（30 分钟防抖）；
   - `storage`：用于持久化本地配置与同步状态；
   - `optional_host_permissions`：默认不申请全站 `<all_urls>` 权限，仅在用户主动配置自建服务器地址或点击「刷新截屏」时，按需申请对应站点的访问权限。

3. **第三方与云端服务**
   - 若你选择连接**自建服务器**，书签与登录凭证仅发送至你本人填写的服务器地址；
   - 本扩展不包含任何第三方广告 SDK、行为统计脚本或数据转售行为；
   - 官方托管云端服务上线后，将在独立的云端服务条款与隐私说明中明确列出数据传输、加密存储、保留期限与导出/删除权。

4. **数据控制**
   - 你可以随时在工作台导出 JSON 备份、清理本地缓存，或在卸载扩展时彻底清除全部本地数据。

---

## English

CutBookmark is designed with a **local-first** architecture:

- **Offline by default**: Bookmarks, screenshots, tags, notes, visit counts, and trash items are stored exclusively in your browser's local `IndexedDB` (`cutbookmark`) and `chrome.storage.local`. No data leaves your device unless you explicitly connect a remote server.
- **No tracking or ads**: CutBookmark contains no advertising SDKs, third-party analytics, or browsing history collection.
- **Least-privilege permissions**: Instead of requesting `<all_urls>` upfront, host permissions are requested on demand via `optional_host_permissions` only when you log into a self-hosted server or refresh a bookmark screenshot.
- **Self-hosted servers**: Credentials and synced items are sent solely to the endpoint you explicitly configure.
- **User control**: You can export, edit, or delete all locally stored data at any time.
