import jwt from 'jsonwebtoken';
import { parseCookie, stringifySetCookie } from 'cookie';

const COOKIE = 'adminToken';
const SESSION_SECONDS = 60 * 60 * 12;

export function verifyAdmin(req) {
  const token = parseCookie(req.headers.cookie || '')[COOKIE];
  if (!token) return false;
  try {
    return jwt.verify(token, process.env.JWT_SECRET).isAdmin === true;
  } catch {
    return false;
  }
}

function setCookie(res, value, maxAge) {
  res.setHeader('Set-Cookie', stringifySetCookie({
    name: COOKIE,
    value,
    httpOnly: true,
    secure: Boolean(process.env.VERCEL) && process.env.VERCEL_ENV !== 'development',
    sameSite: 'strict',
    path: '/',
    maxAge
  }));
}

export function startSession(res) {
  const token = jwt.sign({ isAdmin: true }, process.env.JWT_SECRET, { expiresIn: SESSION_SECONDS });
  setCookie(res, token, SESSION_SECONDS);
}

export function endSession(res) {
  setCookie(res, '', 0);
}
