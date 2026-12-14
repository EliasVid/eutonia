import { randomUUID } from 'node:crypto';
import { getRedis } from './_redis.js';
import { listProducts } from './_products.js';
import { admin, HttpError, route } from './_http.js';
import { deleteImages, isOwnImage } from './_storage.js';

// Writes a product and its stock together. Existing variants change by a
// difference, so a sale made while the form was open is not undone.
// ARGV: id, product JSON, "new" | "edit", then (op, field, amount) triples.
const SAVE = `
if ARGV[3] == 'edit' and redis.call('HEXISTS', KEYS[1], ARGV[1]) == 0 then return 0 end
redis.call('HSET', KEYS[1], ARGV[1], ARGV[2])
for i = 4, #ARGV, 3 do
  local op, field, amount = ARGV[i], ARGV[i + 1], ARGV[i + 2]
  if op == 'set' then
    redis.call('HSET', KEYS[2], field, amount)
  elseif op == 'add' then
    if redis.call('HINCRBY', KEYS[2], field, amount) < 0 then redis.call('HSET', KEYS[2], field, 0) end
  else
    redis.call('HDEL', KEYS[2], field)
  end
end
return 1`;

const text = (value, max) => (typeof value === 'string' ? value.trim().slice(0, max) : '');
const isCount = (value) => Number.isInteger(value) && value >= 0 && value <= 100000;

function readProduct(body) {
  const name = text(body?.name, 120);
  const category = text(body?.category, 40);
  const price = Number(body?.price);
  if (!name) throw new HttpError(400, 'Escribe el nombre del producto.');
  if (!category) throw new HttpError(400, 'Elige una categoría.');
  if (!Number.isInteger(price) || price <= 0) {
    throw new HttpError(400, 'El precio debe ser un número entero mayor que cero.');
  }
  const images = Array.isArray(body.images) ? body.images.slice(0, 8) : [];
  if (!images.length) throw new HttpError(400, 'Agrega al menos una foto.');
  if (!images.every((image) => isOwnImage(image?.full) && isOwnImage(image?.thumb))) {
    throw new HttpError(400, 'Una de las fotos no es válida. Vuelve a subirla.');
  }
  return {
    name,
    category,
    price,
    description: text(body.description, 1000),
    style: text(body.style, 200), // Only read by the outfit matcher
    images: images.map(({ full, thumb }) => ({ full, thumb }))
  };
}

// Returns the clean variants plus the stock changes they imply.
function readVariants(body, productId, previous = []) {
  const input = Array.isArray(body?.variants) ? body.variants.slice(0, 60) : [];
  if (!input.length) throw new HttpError(400, 'Agrega al menos un tono con su cantidad.');

  const known = new Set(previous.map((variant) => variant.id));
  const seen = new Set();
  const ops = [];
  const variants = input.map((item) => {
    const tone = text(item?.tone, 40);
    const size = text(item?.size, 40) || 'Única';
    if (!tone) throw new HttpError(400, 'Cada variante necesita un tono.');
    const label = `${tone}|${size.toLowerCase()}`;
    if (seen.has(label)) throw new HttpError(400, 'Hay dos variantes con el mismo tono y talla.');
    seen.add(label);

    if (item.id !== undefined) {
      if (!known.delete(item.id)) throw new HttpError(409, 'Este producto cambió. Recarga la página e intenta de nuevo.');
      const delta = item.stockDelta ?? 0;
      if (!isCount(Math.abs(delta))) throw new HttpError(400, 'La cantidad debe ser un número entero.');
      if (delta !== 0) ops.push('add', `${productId}:${item.id}`, delta);
      return { id: item.id, tone, size };
    }
    if (!isCount(item.stock)) throw new HttpError(400, 'La cantidad debe ser un número entero.');
    const id = randomUUID().slice(0, 8);
    ops.push('set', `${productId}:${id}`, item.stock);
    return { id, tone, size };
  });
  for (const id of known) ops.push('remove', `${productId}:${id}`, 0);
  return { variants, ops };
}

async function findProduct(redis, id) {
  const raw = id ? await redis.hget('products', String(id)) : null;
  if (!raw) throw new HttpError(404, 'Ese producto ya no existe.');
  return JSON.parse(raw);
}

export default route({
  async GET(req, res) {
    return res.status(200).json(await listProducts());
  },

  POST: admin(async (req, res) => {
    const redis = getRedis();
    const fields = readProduct(req.body);
    readVariants(req.body, ''); // validate before using up a number
    const id = String(await redis.incr('products:seq'));
    const { variants, ops } = readVariants(req.body, id);
    const product = { id, ...fields, variants, createdAt: new Date().toISOString() };
    await redis.eval(SAVE, 2, 'products', 'stock', id, JSON.stringify(product), 'new', ...ops);
    return res.status(201).json(product);
  }),

  PUT: admin(async (req, res) => {
    const redis = getRedis();
    const previous = await findProduct(redis, req.body?.id);
    const fields = readProduct(req.body);
    const { variants, ops } = readVariants(req.body, previous.id, previous.variants);
    const product = { ...previous, ...fields, variants };
    const saved = await redis.eval(SAVE, 2, 'products', 'stock', product.id, JSON.stringify(product), 'edit', ...ops);
    if (!saved) throw new HttpError(404, 'Ese producto ya no existe.');

    const kept = new Set(product.images.map((image) => image.full));
    await deleteImages(previous.images.filter((image) => !kept.has(image.full)));
    return res.status(200).json(product);
  }),

  DELETE: admin(async (req, res) => {
    const redis = getRedis();
    const product = await findProduct(redis, req.query.id);
    await redis.multi()
      .hdel('products', product.id)
      .hdel('stock', ...product.variants.map((variant) => `${product.id}:${variant.id}`))
      .exec();
    await deleteImages(product.images);
    return res.status(200).json({ ok: true });
  })
});
