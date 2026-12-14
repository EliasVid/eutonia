// npm run dev: runs the whole site locally. Anything missing from .env.local is
// replaced by a local version kept in .dev/tienda, so no accounts are needed to start.
import fs from 'node:fs/promises';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import bcrypt from 'bcryptjs';

const port = Number(process.env.PORT || 3000);
const devDir = path.resolve('.dev/tienda');
const uploads = path.join(devDir, 'uploads');
const redisDir = path.join(devDir, 'redis');
await fs.mkdir(uploads, { recursive: true });
await fs.mkdir(redisDir, { recursive: true });

if (!process.env.R2_ENDPOINT) {
  process.env.LOCAL_UPLOADS_DIR = uploads;
  process.env.R2_PUBLIC_URL = '/uploads';
  console.log('Images: local folder .dev/tienda/uploads');
}
process.env.JWT_SECRET ||= randomBytes(32).toString('hex');
if (!process.env.ADMIN_PASSWORD_HASH) {
  process.env.ADMIN_PASSWORD_HASH = await bcrypt.hash('eutonia', 10);
  console.log('Admin password: eutonia (local only)');
}

const aiKey = ['OPENROUTER_API_KEY', 'GEMINI_API_KEY'].find((name) => process.env[name]);
console.log(aiKey === 'GEMINI_API_KEY' ? 'Outfit matcher: free Gemini, so use test photos only, never customers\''
  : aiKey ? 'Outfit matcher: Qwen on OpenRouter, each search is paid'
    : 'Outfit matcher: off until GEMINI_API_KEY is in .env.local');

let localRedis;
if (!process.env.REDIS_URL) {
  console.log('Starting local Redis (the first run compiles it, about a minute)...');
  const { RedisMemoryServer } = await import('redis-memory-server');
  localRedis = new RedisMemoryServer({
    instance: { ip: '127.0.0.1', args: ['--dir', redisDir, '--appendonly', 'yes'] }
  });
  process.env.REDIS_URL = `redis://${await localRedis.getHost()}:${await localRedis.getPort()}`;
}

const { getRedis } = await import('../api/_redis.js');
if (localRedis && process.env.LOCAL_UPLOADS_DIR && !(await getRedis().exists('products'))) {
  const { importCatalog } = await import('./import-catalog.js');
  console.log(`Added ${await importCatalog()} products from catalogo/`);
}

const { createServer } = await import('./server.js');
createServer().listen(port, '127.0.0.1', () => console.log(`Ready: http://localhost:${port}`));

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, async () => {
    await getRedis().quit().catch(() => {});
    await localRedis?.stop();
    process.exit(0);
  });
}
