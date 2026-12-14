import bcrypt from 'bcryptjs';
import { countUse, getRedis } from './_redis.js';
import { startSession } from './_auth.js';
import { clientIp, HttpError, route, setting } from './_http.js';

const MAX_ATTEMPTS = 8;
const WINDOW_SECONDS = 15 * 60;

export default route({
  async POST(req, res) {
    const password = req.body?.password;
    if (typeof password !== 'string' || !password) {
      throw new HttpError(400, 'Escribe la contraseña.');
    }

    const passwordHash = setting('ADMIN_PASSWORD_HASH');
    setting('JWT_SECRET');
    const key = `login:${clientIp(req)}`;
    if (await countUse(key, WINDOW_SECONDS) > MAX_ATTEMPTS) {
      throw new HttpError(429, 'Demasiados intentos. Espera 15 minutos y vuelve a probar.');
    }

    if (!(await bcrypt.compare(password, passwordHash))) {
      throw new HttpError(401, 'La contraseña no es correcta.');
    }

    await getRedis().del(key);
    startSession(res);
    return res.status(200).json({ ok: true });
  }
});
