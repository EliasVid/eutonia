import { verifyAdmin } from './_auth.js';

export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

// Reads a required setting. Only its name is ever shown, never a value.
export function setting(name) {
  if (!process.env[name]) throw new HttpError(500, `Falta configurar ${name} en el servidor.`);
  return process.env[name];
}

// Vercel sets x-real-ip itself, so visitors can't fake it there.
export const clientIp = (req) => req.headers['x-real-ip'] || req.socket?.remoteAddress || 'unknown';

// Marks a handler as admin only.
export function admin(handler) {
  return (req, res) => {
    if (!verifyAdmin(req)) throw new HttpError(401, 'Inicia sesión para continuar.');
    return handler(req, res);
  };
}

// Builds a Vercel function from a { GET, POST, ... } map. HttpErrors reach the
// browser with their message; anything else is logged and hidden.
export function route(handlers) {
  return async (req, res) => {
    const handler = handlers[req.method];
    if (!handler) {
      res.setHeader('Allow', Object.keys(handlers).join(', '));
      return res.status(405).json({ error: 'Método no permitido.' });
    }
    res.setHeader('Cache-Control', 'no-store');
    try {
      return await handler(req, res);
    } catch (error) {
      if (error instanceof HttpError) {
        return res.status(error.status).json({ error: error.message });
      }
      console.error(error);
      return res.status(500).json({ error: 'Algo falló en el servidor. Intenta de nuevo.' });
    }
  };
}
