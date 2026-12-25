import { createServerApp } from './app.js';

const port = Number.parseInt(process.env.PORT || '38112', 10);
const adminUsername = process.env.ADMIN_USERNAME || 'admin';
const adminPassword = process.env.ADMIN_PASSWORD || 'changeme';

if (adminPassword === 'changeme') {
  console.warn('[CutBookmark Server] 警告：当前正在使用默认密码 "changeme"，公网部署前请务必设置 ADMIN_PASSWORD！');
}

const { server, close } = createServerApp({
  adminUsername,
  adminPassword
});

server.listen(port, '0.0.0.0', () => {
  console.log(`[CutBookmark Server] 已启动：http://0.0.0.0:${port} (admin=${adminUsername})`);
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, async () => {
    await close();
    process.exit(0);
  });
}
