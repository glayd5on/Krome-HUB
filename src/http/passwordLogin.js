import { createHmac, scryptSync, timingSafeEqual } from 'node:crypto';
import express, { Router } from 'express';
import { readCookie } from './cookies.js';
import { HttpError } from './errors.js';
import { loginPage } from './loginPage.js';
import { sameOrigin } from './sameOrigin.js';

const COOKIE = 'hub_sessao';
const SESSION_MS = 30 * 24 * 60 * 60 * 1000;
const MAX_FAILURES = 10;
const FAILURE_WINDOW_MS = 15 * 60 * 1000;

/**
 * Optional guard for a server (HUB_PASSWORD set) in place of localOnly: one
 * password, then a signed session cookie. The cookie is HttpOnly, Secure and
 * SameSite=Strict, and cross-site requests are still refused (Origin must
 * match Host), so other sites can't use the HUB or replace the cookies.
 *
 * Sessions are signed with a key derived from the password: changing
 * HUB_PASSWORD signs everyone out, and they survive restarts and redeploys.
 */
export function passwordLogin({ password, now = Date.now }) {
  const key = scryptSync(password, 'hub-do-editor/sessao', 32);
  const sign = (text) => createHmac('sha256', key).update(text).digest();
  const expected = sign(`senha:${password}`);
  const failures = new Map();

  const isAuthenticated = (req) => {
    const [expires, signature] = readCookie(req, COOKIE)?.split('.') ?? [];
    if (!(Number(expires) > now()) || !signature) return false;
    return safeEqual(Buffer.from(signature, 'base64url'), sign(`sessao:${expires}`));
  };

  const tooManyFailures = (ip) => {
    const entry = failures.get(ip);
    if (entry && entry.resetAt <= now()) failures.delete(ip);
    return (failures.get(ip)?.count ?? 0) >= MAX_FAILURES;
  };

  const recordFailure = (ip) => {
    if (failures.size > 1000) {
      for (const [address, entry] of failures) if (entry.resetAt <= now()) failures.delete(address);
    }
    const entry = failures.get(ip) ?? { count: 0, resetAt: now() + FAILURE_WINDOW_MS };
    entry.count += 1;
    failures.set(ip, entry);
  };

  const router = Router();

  router.use(sameOrigin());

  router.get('/login', (req, res) => {
    if (isAuthenticated(req)) return res.redirect(303, '/');
    sendPage(res, 200);
  });

  router.post('/login', express.urlencoded({ extended: false, limit: '4kb' }), (req, res) => {
    if (tooManyFailures(req.ip)) {
      return sendPage(res, 429, 'Muitas tentativas. Espere alguns minutos e tente de novo.');
    }
    if (!safeEqual(sign(`senha:${String(req.body?.password ?? '')}`), expected)) {
      recordFailure(req.ip);
      return sendPage(res, 401, 'Senha incorreta.');
    }

    failures.delete(req.ip);
    const expires = now() + SESSION_MS;
    const token = `${expires}.${sign(`sessao:${expires}`).toString('base64url')}`;
    res.cookie(COOKIE, token, { ...cookieOptions(req), maxAge: SESSION_MS });
    res.redirect(303, '/');
  });

  router.post('/logout', (req, res) => {
    res.clearCookie(COOKIE, cookieOptions(req));
    res.redirect(303, '/login');
  });

  router.use((req, res, next) => {
    if (isAuthenticated(req)) return next();

    if (req.path.startsWith('/api/')) {
      return next(new HttpError(401, 'Entre com a senha do Hub do Editor.', { code: 'LOGIN_REQUIRED' }));
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      return next(new HttpError(401, 'Entre com a senha do Hub do Editor.', { code: 'LOGIN_REQUIRED' }));
    }
    // A link from another site doesn't carry SameSite=Strict cookies. Reloading
    // from this page makes the request same-site, so a signed-in user stays in.
    if (req.headers['sec-fetch-site'] === 'cross-site') {
      return res.type('html').set('Cache-Control', 'no-store').send('<!doctype html><meta http-equiv="refresh" content="0">');
    }
    res.redirect(303, '/login');
  });

  return router;
}

function sendPage(res, status, error) {
  res.status(status).type('html').set('Cache-Control', 'no-store').send(loginPage({ error }));
}

function cookieOptions(req) {
  // Railway (and any HTTPS proxy) serves the site over HTTPS. Plain-HTTP tests on
  // localhost would never get a Secure cookie back in Safari, so only there it's dropped.
  const secure = req.secure || !['localhost', '127.0.0.1'].includes(req.hostname);
  return { httpOnly: true, secure, sameSite: 'strict', path: '/' };
}

function safeEqual(a, b) {
  return a.length === b.length && timingSafeEqual(a, b);
}
