import { getRedis } from './_redis.js';

// Every product with its current stock, newest first.
export async function listProducts() {
  const [[, products], [, stock]] = await getRedis().multi()
    .hgetall('products')
    .hgetall('stock')
    .exec();
  return Object.values(products)
    .map((raw) => JSON.parse(raw))
    .map((product) => ({
      ...product,
      variants: product.variants.map((variant) => ({
        ...variant,
        stock: Number(stock[`${product.id}:${variant.id}`] || 0)
      }))
    }))
    .sort((a, b) => Number(b.id) - Number(a.id));
}
