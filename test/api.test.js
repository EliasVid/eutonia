import { after, before, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import bcrypt from 'bcryptjs';
import { RedisMemoryServer } from 'redis-memory-server';

let redisServer, server, redis, base, uploads, cookie;

before(async () => {
  redisServer = new RedisMemoryServer();
  uploads = await fs.mkdtemp(path.join(os.tmpdir(), 'eutonia-'));
  Object.assign(process.env, {
    REDIS_URL: `redis://${await redisServer.getHost()}:${await redisServer.getPort()}`,
    LOCAL_UPLOADS_DIR: uploads,
    R2_PUBLIC_URL: 'http://img.test',
    JWT_SECRET: 'test-secret',
    ADMIN_PASSWORD_HASH: await bcrypt.hash('clave', 4)
  });
  redis = (await import('../api/_redis.js')).getRedis();
  server = (await import('../scripts/server.js')).createServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  server.close();
  await redis.quit();
  await redisServer.stop();
  await fs.rm(uploads, { recursive: true, force: true });
});

beforeEach(async () => {
  await redis.flushall();
  const res = await fetch(`${base}/api/login`, json('POST', { password: 'clave' }));
  cookie = res.headers.get('set-cookie').split(';')[0];
});

function json(method, body) {
  return { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) };
}

async function call(method, url, body, withCookie = true) {
  const options = body ? json(method, body) : { method, headers: {} };
  if (withCookie) options.headers.cookie = cookie;
  const res = await fetch(base + url, options);
  return { status: res.status, body: await res.json() };
}

const image = { full: 'http://img.test/a.webp', thumb: 'http://img.test/a-s.webp' };
const draft = (extra = {}) => ({
  name: 'Aretes Luna', category: 'aretes', price: 45000, description: '', images: [image],
  variants: [{ tone: 'dorado', size: '', stock: 3 }, { tone: 'plateado', size: '', stock: 1 }], ...extra
});
const create = async (extra) => (await call('POST', '/api/products', draft(extra))).body;
const stockOf = async (product, index) =>
  (await call('GET', '/api/products')).body.find((p) => p.id === product.id).variants[index].stock;

test('admin routes need a login', async () => {
  for (const [method, url] of [
    ['POST', '/api/products'], ['PUT', '/api/products'], ['DELETE', '/api/products?id=1'],
    ['GET', '/api/sales'], ['POST', '/api/sales'], ['DELETE', '/api/sales?id=1'],
    ['POST', '/api/upload'], ['GET', '/api/session']
  ]) {
    const { status } = await call(method, url, method === 'GET' || method === 'DELETE' ? null : {}, false);
    assert.equal(status, 401, `${method} ${url}`);
  }
  assert.equal((await call('GET', '/api/products', null, false)).status, 200);
});

test('a forged session is rejected', async () => {
  const good = cookie;
  cookie = 'adminToken=eyJhbGciOiJub25lIn0.eyJpc0FkbWluIjp0cnVlfQ.';
  assert.equal((await call('GET', '/api/session')).status, 401);
  cookie = good;
  assert.equal((await call('GET', '/api/session')).status, 200);
});

test('login attempts are limited', async () => {
  let last;
  for (let i = 0; i < 9; i++) last = await call('POST', '/api/login', { password: 'no' });
  assert.equal(last.status, 429);
});

test('create, edit and delete a product', async () => {
  const product = await create();
  assert.equal(product.id, '1');
  assert.equal(product.variants[0].size, 'Única');
  assert.equal(await stockOf(product, 0), 3);

  const [gold] = product.variants;
  const edited = await call('PUT', '/api/products', draft({
    id: product.id, name: 'Aretes Sol', price: 50000,
    variants: [{ ...gold, stockDelta: 2 }, { tone: 'perla', stock: 4 }]
  }));
  assert.equal(edited.status, 200);
  const [listed] = (await call('GET', '/api/products')).body;
  assert.equal(listed.name, 'Aretes Sol');
  assert.deepEqual(listed.variants.map((v) => [v.tone, v.stock]), [['dorado', 5], ['perla', 4]]);
  assert.equal(await redis.hlen('stock'), 2, 'the removed variant leaves no stock behind');

  assert.equal((await call('DELETE', `/api/products?id=${product.id}`)).status, 200);
  assert.deepEqual((await call('GET', '/api/products')).body, []);
  assert.equal(await redis.hlen('stock'), 0);
  assert.equal((await call('PUT', '/api/products', draft({ id: product.id }))).status, 404);
});

test('invalid products are rejected', async () => {
  for (const bad of [
    { name: ' ' }, { price: 0 }, { price: 10.5 }, { category: '' }, { images: [] }, { variants: [] },
    { images: [{ full: 'javascript:alert(1)', thumb: 'x' }] },
    { variants: [{ tone: 'dorado', stock: -1 }] },
    { variants: [{ tone: 'dorado', stock: 1 }, { tone: 'dorado', stock: 2 }] }
  ]) {
    assert.equal((await call('POST', '/api/products', draft(bad))).status, 400, JSON.stringify(bad));
  }
});

test('editing does not undo a sale made while the form was open', async () => {
  const product = await create();
  const [gold, silver] = product.variants;
  await call('POST', '/api/sales', { productId: product.id, variantId: gold.id });
  await call('PUT', '/api/products', draft({ id: product.id, variants: [{ ...gold, stockDelta: 0 }, silver] }));
  assert.equal(await stockOf(product, 0), 2);
});

test('the last unit can only be sold once', async () => {
  const product = await create();
  const sell = () => call('POST', '/api/sales', { productId: product.id, variantId: product.variants[1].id });
  const statuses = (await Promise.all([sell(), sell(), sell()])).map((r) => r.status).sort();
  assert.deepEqual(statuses, [201, 409, 409]);
  assert.equal(await stockOf(product, 1), 0);
  assert.equal((await call('GET', '/api/sales')).body.sales.length, 1);
});

test('the price comes from the catalog, and deleting a sale restores stock', async () => {
  const product = await create();
  const { body } = await call('POST', '/api/sales', {
    productId: product.id, variantId: product.variants[0].id, quantity: 2, price: 1
  });
  assert.equal(body.sale.price, 45000);
  assert.equal(body.stock, 1);
  assert.equal((await call('GET', '/api/sales')).body.monthTotal, 90000);

  const removed = await call('DELETE', `/api/sales?id=${body.sale.id}`);
  assert.deepEqual(removed.body, { restocked: true });
  assert.equal(await stockOf(product, 0), 3);
  assert.equal((await call('DELETE', `/api/sales?id=${body.sale.id}`)).status, 404);
  assert.equal(await stockOf(product, 0), 3, 'a second delete must not add stock again');
});

test('sales survive deleting their product', async () => {
  const product = await create();
  const { body } = await call('POST', '/api/sales', { productId: product.id, variantId: product.variants[0].id });
  await call('DELETE', `/api/products?id=${product.id}`);
  assert.equal((await call('GET', '/api/sales')).body.sales[0].name, 'Aretes Luna');
  assert.deepEqual((await call('DELETE', `/api/sales?id=${body.sale.id}`)).body, { restocked: false });
  assert.equal(await redis.hlen('stock'), 0);
});

test('sales are grouped by the day in Bogotá', async () => {
  const add = async (id, createdAt, price) => {
    await redis.hset('sales', id, JSON.stringify({ id, createdAt, price, quantity: 1, name: id }));
    await redis.zadd('sales:index', Date.parse(createdAt), id);
  };
  await add('late', '2026-12-01T04:30:00Z', 100); // Nov 30, 11:30 pm in Bogotá
  await add('early', '2026-12-01T05:10:00Z', 10); // Dec 1, 12:10 am in Bogotá

  const nov = (await call('GET', '/api/sales?date=2026-11-30')).body;
  assert.deepEqual(nov.sales.map((s) => s.id), ['late']);
  assert.equal(nov.monthTotal, 100);

  const dec = (await call('GET', '/api/sales?date=2026-12-01')).body;
  assert.deepEqual(dec.sales.map((s) => s.id), ['early']);
  assert.equal(dec.monthTotal, 10);
  assert.deepEqual(dec.week.slice(-2), [{ date: '2026-11-30', total: 100 }, { date: '2026-12-01', total: 10 }]);
  assert.equal((await call('GET', '/api/sales?date=2026-02-31')).status, 400);
});

// Replaces only the AI service; everything else goes through the real fetch.
async function withAI(reply, run) {
  const realFetch = globalThis.fetch;
  const requests = [];
  globalThis.fetch = async (url, options) => {
    if (String(url).startsWith(base)) return realFetch(url, options);
    requests.push({ url: String(url), key: options.headers.Authorization, body: JSON.parse(options.body) });
    const { status = 200, content = reply } = reply;
    return new Response(status === 200
      ? JSON.stringify({ choices: [{ message: { content: typeof content === 'string' ? content : JSON.stringify(content) } }], usage: {} })
      : 'busy', { status });
  };
  process.env.GEMINI_API_KEY = 'free';
  try {
    await run(requests);
  } finally {
    globalThis.fetch = realFetch;
    for (const name of ['GEMINI_API_KEY', 'OPENROUTER_API_KEY']) delete process.env[name];
  }
}
const photo = 'data:image/jpeg;base64,/9j/4AAQ';
const match = (body = { image: photo }) => call('POST', '/api/match', body, false);

test('the matcher only suggests real products and tones in stock', async () => {
  const earrings = await create({ style: 'Argolla pequeña y elegante' });
  const necklace = await create({ name: 'Collar Sol', category: 'collares', variants: [{ tone: 'dorado', stock: 1 }, { tone: 'negro', stock: 0 }] });
  const soldOut = await create({ name: 'Anillo Agotado', variants: [{ tone: 'dorado', stock: 0 }] });
  const picks = [
    { id: earrings.id, tone: 'plateado', reason: 'Va con el <b>azul</b>' },
    { id: earrings.id, tone: 'dorado', reason: 'repeated' },
    { id: Number(necklace.id), tone: 'negro', reason: 'tone sold out, only gold is left' },
    { id: soldOut.id, tone: 'dorado', reason: 'sold out' },
    { id: '999', tone: 'dorado', reason: 'invented' }, null
  ];
  await withAI(`\`\`\`json\n${JSON.stringify({ outfit: true, picks })}\n\`\`\``, async (requests) => {
    const { status, body } = await match();
    assert.equal(status, 200);
    assert.deepEqual(body.picks.map(({ id, tone }) => [id, tone]), [[earrings.id, 'plateado'], [necklace.id, 'dorado']]);
    const [{ url, body: sent }] = requests;
    assert.match(url, /googleapis/);
    assert.match(sent.messages[0].content, /Argolla pequeña y elegante/);
    assert.doesNotMatch(sent.messages[0].content, /Anillo Agotado/);
    assert.equal(sent.messages[1].content[0].image_url.url, photo);
  });
});

test('the matcher can be limited to some types of accessory', async () => {
  const earrings = await create();
  const necklace = await create({ name: 'Collar Sol', category: 'collares' });
  await create({ name: 'Anillo Mar', category: 'anillos' });
  const picks = [earrings, necklace].map(({ id }) => ({ id, tone: 'dorado', reason: '' }));
  await withAI({ content: { outfit: true, picks } }, async (requests) => {
    const ids = async (categories) => (await match({ image: photo, categories })).body.picks.map(({ id }) => id);
    const prompt = () => requests.at(-1).body.messages[0].content;

    assert.deepEqual(await ids(['collares']), [necklace.id], 'other types are dropped even if the AI picks them');
    assert.match(prompt(), /Collar Sol/);
    assert.doesNotMatch(prompt(), /Aretes Luna|Anillo Mar|No more than 2/);
    assert.deepEqual(await ids(['aretes', 'collares']), [earrings.id, necklace.id]);
    assert.doesNotMatch(prompt(), /Anillo Mar/);
    for (const none of [[], undefined, 'collares']) {
      assert.deepEqual(await ids(none), [earrings.id, necklace.id]);
      assert.match(prompt(), /Anillo Mar/);
      assert.match(prompt(), /No more than 2/);
    }
    const asked = requests.length;
    assert.equal((await match({ image: photo, categories: ['pulseras'] })).status, 409);
    assert.equal(requests.length, asked);
  });
});

test('the matcher explains what went wrong', async () => {
  assert.equal((await match()).status, 409, 'no products yet');
  await create();
  assert.match((await match()).body.error, /GEMINI_API_KEY/);
  for (const image of [undefined, 'https://example.com/a.jpg', 'data:image/svg+xml;base64,AAAA']) {
    assert.equal((await match({ image })).status, 400);
  }
  assert.equal((await match({ image: `data:image/jpeg;base64,${'A'.repeat(1_000_001)}` })).status, 413);
  await withAI({ content: { outfit: false, picks: [] } }, async () => assert.deepEqual((await match()).body, { outfit: false, picks: [] }));
  await withAI({ content: 'sorry' }, async () => assert.equal((await match()).status, 502));
  await withAI({ content: { picks: 'none' } }, async () => assert.equal((await match()).status, 502));
  await withAI({ status: 429 }, async () => assert.equal((await match()).status, 503));
});

test('searches are limited per visitor and per day', async () => {
  await create();
  await withAI({ content: { outfit: false } }, async (requests) => {
    await redis.set('match:day', 200, 'EX', 60);
    assert.equal((await match()).status, 429);
    await redis.flushall();
    await create();
    const statuses = [];
    for (let i = 0; i < 21; i++) statuses.push((await match()).status);
    assert.deepEqual([statuses[19], statuses[20]], [200, 429]);
    assert.equal(requests.length, 20, 'a blocked search never reaches the AI');
  });
});

test('OpenRouter replaces Gemini as soon as its key is set', async () => {
  await create();
  await withAI({ content: { outfit: false } }, async (requests) => {
    assert.equal((await match()).status, 200);
    assert.match(requests[0].url, /googleapis/);
    process.env.OPENROUTER_API_KEY = 'paid';
    assert.equal((await match()).status, 200);
    assert.match(requests[1].url, /openrouter/);
    assert.equal(requests[1].key, 'Bearer paid');
    assert.deepEqual(requests[1].body.reasoning, { enabled: false });
    delete process.env.OPENROUTER_API_KEY;
    delete process.env.GEMINI_API_KEY;
    assert.match((await match()).body.error, /GEMINI_API_KEY/);
  });
});

test('only the admin can have a product described', async () => {
  assert.equal((await call('POST', '/api/describe', { image: photo }, false)).status, 401);
  await withAI({ content: { style: ' Aro dorado mediano ' } }, async () => {
    assert.deepEqual((await call('POST', '/api/describe', { image: photo })).body, { style: 'Aro dorado mediano' });
  });
});

test('the real catalog imports once, and unpriced pieces cannot be sold or suggested', async () => {
  const { importCatalog } = await import('../scripts/import-catalog.js');
  const count = await importCatalog();
  const products = (await call('GET', '/api/products')).body;
  assert.equal(products.length, count);
  await assert.rejects(importCatalog(), /already has products/);

  const { categories, tones } = await import('../public/js/config.js');
  for (const product of products) {
    assert.ok(categories.some(({ key }) => key === product.category), product.name);
    assert.ok(product.variants.every(({ tone }) => tones.some(({ key }) => key === tone)), product.name);
    assert.ok(product.price > 0 || product.priceHint, product.name);
  }
  const photos = products.flatMap((product) => product.images.map((photo) => photo.full));
  assert.equal(new Set(photos).size, photos.length, 'products never share a photo file');

  const unpriced = products.find((product) => !product.price);
  const sale = await call('POST', '/api/sales', { productId: unpriced.id, variantId: unpriced.variants[0].id });
  assert.equal(sale.status, 409);
  await withAI({ content: { picks: [{ id: unpriced.id, tone: unpriced.variants[0].tone }] } }, async (requests) => {
    assert.equal((await match()).status, 502);
    assert.ok(!requests[0].body.messages[0].content.includes(unpriced.name));
  });
  for (const { id } of products) await call('DELETE', `/api/products?id=${id}`);
});

test('photos are uploaded, then removed with their product', async () => {
  const form = new FormData();
  form.append('full', new Blob(['full'], { type: 'image/webp' }), 'a.webp');
  form.append('thumb', new Blob(['thumb'], { type: 'image/webp' }), 'b.webp');
  const res = await fetch(`${base}/api/upload`, { method: 'POST', headers: { cookie }, body: form });
  assert.equal(res.status, 200);
  const product = await create({ images: [await res.json()] });
  assert.equal((await fs.readdir(uploads)).length, 2);
  await call('DELETE', `/api/products?id=${product.id}`);
  assert.equal((await fs.readdir(uploads)).length, 0);

  const svg = new FormData();
  svg.append('full', new Blob(['<svg/>'], { type: 'image/svg+xml' }), 'a.svg');
  svg.append('thumb', new Blob(['<svg/>'], { type: 'image/svg+xml' }), 'a.svg');
  assert.equal((await fetch(`${base}/api/upload`, { method: 'POST', headers: { cookie }, body: svg })).status, 400);
});
