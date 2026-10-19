import { randomUUID } from 'node:crypto';
import { readCookie } from './cookies.js';

const COOKIE = 'hub_navegador';
const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const MAX_AGE_MS = 400 * 24 * 60 * 60 * 1000;

/**
 * On a server shared by a team, gives each browser an anonymous random id
 * (`req.visitorId`), so everyone gets their own download queue.
 */
export function visitorId() {
  return (req, res, next) => {
    let id = readCookie(req, COOKIE);
    if (!ID.test(id ?? '')) {
      id = randomUUID();
      // Lax, not Strict: a link shared in a chat should still open your own queue.
      res.cookie(COOKIE, id, { httpOnly: true, secure: req.secure, sameSite: 'lax', path: '/', maxAge: MAX_AGE_MS });
    }
    req.visitorId = id;
    next();
  };
}
