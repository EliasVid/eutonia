import { randomUUID } from 'node:crypto';
import { getRedis } from './_redis.js';
import { admin, HttpError, route } from './_http.js';
import { addDays, dayStart, isValidDate, monthRange, storeDate } from './_time.js';

// Checks stock, subtracts it and records the sale as one step.
// Returns the remaining stock, or -1 when there is not enough.
const REGISTER = `
local left = tonumber(redis.call('HGET', KEYS[1], ARGV[1]) or '0')
local quantity = tonumber(ARGV[2])
if left < quantity then return -1 end
redis.call('HINCRBY', KEYS[1], ARGV[1], -quantity)
redis.call('HSET', KEYS[2], ARGV[3], ARGV[4])
redis.call('ZADD', KEYS[3], ARGV[5], ARGV[3])
return left - quantity`;

// Deletes a sale and returns its units to stock if the variant still exists.
// Returns 0 = not found, 1 = deleted, 2 = deleted and restocked.
const REMOVE = `
local raw = redis.call('HGET', KEYS[2], ARGV[1])
if not raw then return 0 end
local sale = cjson.decode(raw)
redis.call('HDEL', KEYS[2], ARGV[1])
redis.call('ZREM', KEYS[3], ARGV[1])
local field = sale.productId .. ':' .. sale.variantId
if redis.call('HEXISTS', KEYS[1], field) == 0 then return 1 end
redis.call('HINCRBY', KEYS[1], field, sale.quantity)
return 2`;

const KEYS = ['stock', 'sales', 'sales:index'];
const sum = (sales) => sales.reduce((total, sale) => total + sale.price * sale.quantity, 0);

export default route({
  // Everything the dashboard shows for one day
  GET: admin(async (req, res) => {
    const date = req.query.date || storeDate();
    if (!isValidDate(date)) throw new HttpError(400, 'La fecha no es válida.');

    const redis = getRedis();
    const weekDates = Array.from({ length: 7 }, (_, i) => addDays(date, i - 6));
    const month = monthRange(date);
    const from = weekDates[0] < month.start ? weekDates[0] : month.start;
    const ids = await redis.zrevrangebyscore('sales:index', `(${dayStart(month.end)}`, dayStart(from));
    const rows = ids.length ? await redis.hmget('sales', ...ids) : [];
    const sales = rows.filter(Boolean).map((raw) => {
      const sale = JSON.parse(raw);
      return { ...sale, date: storeDate(new Date(sale.createdAt)) };
    });

    return res.status(200).json({
      date,
      sales: sales.filter((sale) => sale.date === date),
      week: weekDates.map((day) => ({ date: day, total: sum(sales.filter((sale) => sale.date === day)) })),
      monthTotal: sum(sales.filter((sale) => sale.date >= month.start))
    });
  }),

  POST: admin(async (req, res) => {
    const { productId, variantId, quantity = 1 } = req.body || {};
    if (!Number.isInteger(quantity) || quantity < 1) {
      throw new HttpError(400, 'La cantidad debe ser 1 o más.');
    }
    const redis = getRedis();
    const raw = productId ? await redis.hget('products', String(productId)) : null;
    const product = raw && JSON.parse(raw);
    const variant = product?.variants.find((item) => item.id === variantId);
    if (!variant) throw new HttpError(404, 'Ese producto o variante ya no existe.');

    if (!product.price) throw new HttpError(409, 'Agrega el precio de este producto antes de venderlo.');

    const now = new Date();
    const sale = {
      id: randomUUID(),
      createdAt: now.toISOString(),
      productId: product.id,
      variantId: variant.id,
      name: product.name,
      tone: variant.tone,
      size: variant.size,
      price: product.price,
      quantity
    };
    const stock = await redis.eval(REGISTER, 3, ...KEYS,
      `${product.id}:${variant.id}`, quantity, sale.id, JSON.stringify(sale), now.getTime());
    if (stock < 0) throw new HttpError(409, 'No hay suficientes unidades en inventario.');
    return res.status(201).json({ sale, stock });
  }),

  DELETE: admin(async (req, res) => {
    const result = await getRedis().eval(REMOVE, 3, ...KEYS, String(req.query.id || ''));
    if (!result) throw new HttpError(404, 'Esa venta ya no existe.');
    return res.status(200).json({ restocked: result === 2 });
  })
});
