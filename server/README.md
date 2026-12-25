# CutBookmark 开源自建服务 (server/)

零外部依赖的轻量自建后端，基于 **Node.js 22** 内置 `node:sqlite` 与本地文件存储，完整兼容 `chrome/` 扩展当前的 `remoteApi.js` 接口。

## 快速启动

### 方式 1：Docker Compose（推荐）
1. 修改 `docker-compose.yml` 中的 `ADMIN_PASSWORD`；
2. 启动服务：
   ```bash
   docker compose up -d
   ```

### 方式 2：直接运行 Node.js 22
```bash
cp .env.example .env
ADMIN_USERNAME=admin ADMIN_PASSWORD=your-strong-password npm start
```

默认监听 `http://0.0.0.0:38112`，数据与截图保存在 `./data/` 目录。

## 接口清单

| 方法 | 路径 | 鉴权 | 说明 |
| :--- | :--- | :--- | :--- |
| `GET` | `/health` | 无 | 健康检查 |
| `GET` | `/media/:filename` | 无 | 读取书签截图文件 |
| `POST` | `/api/auth/login` | 无 | 登录获取 Bearer Token（30 天有效） |
| `POST` | `/api/bookmarks` | Bearer | 分页查询书签（支持 `keyword`、`tags`、`exclude`、`page`、`limit`） |
| `POST` | `/api/bookmarks/add` | Bearer | 新增或按 `url` 更新书签，自动解析 `imgbase64` 落盘 |
| `POST` | `/api/bookmarks/deleteUrl` | Bearer | 按 `url` 删除书签并清理无引用截图 |

## 运行测试

```bash
npm test
```

> 生产环境建议配合 Nginx / Caddy 配置 HTTPS 反向代理后，再在 Chrome 扩展「设置 → 自建服务器」中填入 `https://your-domain.com` 连接。
