# 截屏书签 · CutBookmark 2.0

开源的智能截屏与书签管理 Chrome 扩展（Manifest V3），基于 **Vite 5 + Vue 3 + Tailwind CSS + Lucide Icons** 构建。默认纯本地离线免费使用，所有书签与快照保存在浏览器 IndexedDB 中，同时支持接入自建后端或未来的官方托管云端服务。

[English Summary](#english-summary) · [隐私政策](./PRIVACY.md) · [MIT License](./LICENSE)

---

## 核心特性

- **一键截屏弹窗（Popup）**
  - 打开任意网页点击扩展图标，自动读取标题与网址并截取当前视口快照；
  - 支持选择 Chrome 文件夹（智能记忆上次选择）、自定义标签与单行笔记，快捷保存后图标点亮五角星徽章。
- **三栏管理工作台**
  - **左栏导航**：快捷视图（全部、置顶、含快照、最近 7 天、高频访问、回收站）、Chrome 原生书签树目录（支持新建、重命名、递归统计书签数量后删除）及标签云筛选；
  - **中栏列表**：全文检索（标题 / URL / 域名 / 标签 / 笔记）、多维排序、卡片/紧凑模式切换、拉选与多选批量拖拽整理；
  - **右栏详情**：网页快照检视与「刷新截屏」、书签标题与 URL 即时编辑（失焦/回车自动保存并同步 Chrome 原生书签与域名）、分类移动、标签管理、笔记自动保存。
- **自动访问计数（30 分钟防抖）**
  - 后台识别已收藏网址加载完成时自动累加访问次数并记录最近访问时间，30 分钟内重复打开不重复计数，工作台内实时静默更新。
- **安全回收站**
  - 免二次确认移入回收站，7 天内可随时恢复，到期自动清理。
- **纯本地离线 + 灵活扩展**
  - 默认零上传、无广告、无跟踪，本地数据完全免费不限量；
  - 支持接入兼容 HTTP API 的**自建服务器**；
  - 官方托管云端 Pro 服务（多端增量同步、WebP 快照云存储、独立 Web 控制台，计划提供 14 天免费试用）正在接入中。

---

## 本地开发与构建

### 安装依赖
```bash
npm install
```

### 启动 Web 开发预览
```bash
npm run dev
```
访问 `http://localhost:5173/` 即可预览工作台界面。如需在本地调试自建后端 API 代理，可通过环境变量指定（无需修改配置文件）：

```bash
VITE_DEV_API_PROXY=http://localhost:8080 npm run dev
```

> 注：Web 预览环境无法直接读取 Chrome 原生书签或调用 `captureVisibleTab` 截图，完整功能请在扩展环境中体验。

### 运行测试
```bash
npm test
```

### 构建并加载 Chrome 扩展
```bash
npm run build
```
构建产物输出至 `dist/` 目录：
1. 打开 Chrome 浏览器，访问 `chrome://extensions/`；
2. 开启右上角 **开发者模式（Developer mode）**；
3. 点击 **加载已解压的扩展程序（Load unpacked）**，选择 `dist/` 目录。

---

## 权限最小化说明

本扩展遵循最小权限原则：
- `bookmarks`：读取、整理和双向同步 Chrome 原生书签树；
- `storage`：保存扩展设置、同步时间戳与服务模式偏好；
- `tabs` / `activeTab`：读取当前标签页标题与 URL、截取当前视口快照、识别已收藏网址并更新图标状态；
- `host_permissions`：仅默认声明官方 API 域名 `https://api.cutbookmark.com/*`；
- `optional_host_permissions`：仅在用户点击「登录自建服务器」或「刷新截屏」时按需动态申请对应站点权限。

---

## English Summary

**CutBookmark 2.0** is an open-source visual screenshot and bookmark manager for Chrome (MV3), built with Vue 3, Vite 5, and Tailwind CSS.

- **Local-First & Free**: Bookmarks, screenshots, tags, notes, and trash are stored locally in IndexedDB with zero mandatory cloud upload.
- **Two-Way Chrome Bookmarks Sync**: Seamlessly manages your existing Chrome bookmark folders with drag-and-drop and inline title/URL editing.
- **Smart Visit Tracking**: Automatically counts visits to bookmarked pages with a 30-minute debounce window.
- **Self-Hosted & Cloud Ready**: Works offline by default, supports connecting a self-hosted backend via Bearer token auth, and reserves the integration slot for the upcoming official managed cloud service (14-day trial + Pro subscription).
- **Least-Privilege Permissions**: Uses `optional_host_permissions` to request origin access only when connecting a self-hosted server or refreshing a webpage screenshot.

## License

Licensed under the [MIT License](./LICENSE).
