// Fills an empty store with catalogo/productos.json and its photos.
// npm run dev does it by itself; npm run import does it for the live store, whose values go in
// .env.live so that npm run dev never touches it.
import { randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getRedis } from '../api/_redis.js';
import { saveImage } from '../api/_storage.js';

const folder = fileURLToPath(new URL('../catalogo', import.meta.url));

export async function importCatalog() {
  const redis = getRedis();
  if (await redis.exists('products')) throw new Error('This store already has products. Nothing was imported.');
  const items = JSON.parse(await fs.readFile(path.join(folder, 'productos.json'), 'utf8'));

  for (const { photos, variants: units, ...fields } of items) {
    // Each product gets its own copy, because deleting a product deletes its photos
    const images = await Promise.all(photos.map(async (photo) => ({
      full: await saveImage(path.join(folder, 'fotos', `${photo}.webp`), 'image/webp'),
      thumb: await saveImage(path.join(folder, 'fotos', `${photo}-mini.webp`), 'image/webp')
    })));
    const id = String(await redis.incr('products:seq'));
    const variants = units.map(({ tone, size = 'Única' }) => ({ id: randomUUID().slice(0, 8), tone, size }));
    const stock = Object.fromEntries(variants.map((variant, i) => [`${id}:${variant.id}`, units[i].stock]));
    await redis.multi()
      .hset('products', id, JSON.stringify({ id, ...fields, images, variants, createdAt: new Date().toISOString() }))
      .hset('stock', stock)
      .exec();
  }
  return items.length;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  for (const name of ['REDIS_URL', 'R2_ENDPOINT', 'R2_ACCESS_KEY_ID', 'R2_SECRET_ACCESS_KEY', 'R2_BUCKET', 'R2_PUBLIC_URL']) {
    if (!process.env[name]) throw new Error(`Add ${name} to .env.live first.`);
  }
  console.log(`Imported ${await importCatalog()} products.`);
  await getRedis().quit();
}
