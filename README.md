# 截屏书签 · CutBookmark 2.0

开源的智能截屏与书签管理项目，包含 **Chrome 扩展（`chrome/`）** 与 **可自建后端服务（`server/`）**。默认纯本地离线免费使用，所有书签与快照保存在浏览器 IndexedDB 中，同时支持部署开源自建服务或接入官方托管云端服务。

[English Summary](#english-summary) · [隐私政策](./PRIVACY.md) · [MIT License](./LICENSE)

---

## 目录结构

```text
chrome-bookmark/
├── chrome/          # Chrome 扩展 (Vite 5 + Vue 3 + Tailwind CSS + MV3)
├── server/          # 开源可自建服务 (Node.js 22 + 内置 node:sqlite + Docker)
├── package.json     # 根目录快捷脚本
├── PRIVACY.md       # 隐私政策
└── LICENSE          # MIT License
```

> 官方闭源托管云端服务（基于 Cloudflare Workers + D1 + R2，含多端增量同步、WebP 快照云存储、Web 控制台与 14 天免费试用）位于独立私有仓库。

---

## 快速开始

### 1. Chrome 扩展（`chrome/`）

```bash
# 安装依赖（仅需在 chrome/ 目录执行一次）
npm --prefix chrome install

# Web 开发预览（http://localhost:5173/）
npm run dev

# 如需代理调试自建后端 API
VITE_DEV_API_PROXY=http://localhost:38112 npm run dev

# 构建扩展产物（输出至 chrome/dist/）
npm run build
```

加载方式：
1. 打开 Chrome 访问 `chrome://extensions/`；
2. 开启右上角 **开发者模式（Developer mode）**；
3. 点击 **加载已解压的扩展程序（Load unpacked）**，选择 `chrome/dist/` 目录。

### 2. 开源自建服务（`server/`）

零外部依赖的轻量后端（Node.js 22 + 内置 SQLite），兼容扩展现有 `remoteApi.js` 全部接口：

```bash
# 直接运行 Node.js 22
ADMIN_USERNAME=admin ADMIN_PASSWORD=your-strong-password npm run server:start

# 或使用 Docker Compose
cd server && docker compose up -d
```

详见 [server/README.md](./server/README.md)。

### 3. 运行测试

```bash
# 运行全部测试（chrome + server）
npm test

# 单独运行
npm run test:chrome
npm run test:server
```

---

## 核心特性

- **一键截屏弹窗（Popup）**：自动读取标题与网址并截取视口快照，选择 Chrome 文件夹（记忆上次选择）、标签与笔记快捷保存。
- **三栏管理工作台**：左栏快捷视图 / 原生书签树 / 标签云，中栏全文检索与拉选批量拖拽整理，右栏快照检视、标题与 URL 即时编辑（失焦/回车自动保存并同步 Chrome 原生书签）。
- **自动访问计数（30 分钟防抖）**：后台识别已收藏网址加载完成时自动累加访问次数并记录最近访问时间，工作台实时静默更新。
- **安全回收站**：免二次确认移入回收站，7 天内可随时恢复。
- **权限最小化**：默认不申请 `<all_urls>`，仅在登录自建服务器或点击「刷新截屏」时按需通过 `optional_host_permissions` 动态申请单站点权限。

---

## English Summary

**CutBookmark 2.0** is an open-source visual screenshot and bookmark manager monorepo containing:

- `chrome/` — Chrome Extension (MV3, Vue 3, Vite 5, Tailwind CSS), local-first and free offline via IndexedDB.
- `server/` — Zero-dependency self-hosted backend (Node.js 22 + built-in `node:sqlite` + Docker), compatible with the extension's Bearer-token HTTP API.

Official managed cloud sync (Cloudflare Workers + D1 + R2) is developed in a separate private repository.

## License

Licensed under the [MIT License](./LICENSE).
