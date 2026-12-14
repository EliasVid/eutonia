// Minimal stand-in for Vercel: serves public/ with clean URLs and runs api/*.js
// with the same req.body / req.query / res.json helpers.
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp'
};

async function runFunction(name, url, req, res) {
  const file = path.join(root, 'api', `${name}.js`);
  if (!/^[a-z-]+$/.test(name) || !(await fs.stat(file).catch(() => null))) {
    res.writeHead(404).end();
    return;
  }
  req.query = Object.fromEntries(url.searchParams);
  res.status = (code) => { res.statusCode = code; return res; };
  res.json = (data) => {
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(JSON.stringify(data));
    return res;
  };
  if (req.headers['content-type']?.startsWith('application/json')) {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    try {
      req.body = JSON.parse(Buffer.concat(chunks).toString() || 'null');
    } catch {
      return res.status(400).json({ error: 'Invalid JSON' });
    }
  }
  const { default: handler } = await import(file);
  await handler(req, res);
}

async function serveFile(base, pathname, res) {
  const target = path.join(base, path.normalize(decodeURIComponent(pathname)));
  if (target !== base && !target.startsWith(base + path.sep)) return false;
  for (const file of [target, `${target}.html`, path.join(target, 'index.html')]) {
    const body = await fs.readFile(file).catch(() => null);
    if (!body) continue;
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
    res.end(body);
    return true;
  }
  return false;
}

export function createServer() {
  return http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://localhost');
      if (url.pathname.startsWith('/api/')) {
        return await runFunction(url.pathname.slice(5), url, req, res);
      }
      const uploads = process.env.LOCAL_UPLOADS_DIR;
      if (uploads && url.pathname.startsWith('/uploads/')
        && await serveFile(uploads, url.pathname.slice('/uploads'.length), res)) return;
      if (await serveFile(path.join(root, 'public'), url.pathname, res)) return;
      res.writeHead(404, { 'Content-Type': 'text/plain' }).end('Not found');
    } catch (error) {
      console.error(error);
      if (!res.headersSent) res.writeHead(500);
      res.end();
    }
  });
}
