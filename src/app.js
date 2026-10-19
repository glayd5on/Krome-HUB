import express from 'express';
import { config } from './config.js';
import { errorHandler, notFound } from './http/errors.js';
import { localOnly } from './http/localOnly.js';
import { passwordLogin } from './http/passwordLogin.js';
import { sameOrigin } from './http/sameOrigin.js';
import { visitorId } from './http/visitor.js';
import { jobsRouter } from './routes/jobs.js';
import { mediaRouter } from './routes/media.js';
import { systemRouter } from './routes/system.js';

const LOOPBACK_HOSTS = ['127.0.0.1', 'localhost', '::1'];

/**
 * Wires the HTTP layer; every dependency is passed in so tests can swap them.
 * On this computer (loopback `host`) only this machine is accepted. On a
 * server (HOST=0.0.0.0) the page opens straight away, or behind a login when
 * a `password` (HUB_PASSWORD) is set; cross-site requests are refused either way.
 */
export function createApp({
  providers, jobs, tools, instagramCookies, host = config.host, password = config.password,
}) {
  const isServer = !LOOPBACK_HOSTS.includes(host);
  const app = express();

  app.disable('x-powered-by');
  // For the platform's health check, which comes from its own address and host name.
  app.get('/healthz', (req, res) => res.json({ ok: true }));

  if (isServer) app.set('trust proxy', 1); // Railway's HTTPS proxy: real client IP and protocol
  if (password) {
    app.use(passwordLogin({ password }));
  } else if (isServer) {
    app.use(sameOrigin());
  } else {
    app.use(localOnly());
  }
  if (isServer) app.use(visitorId()); // one download queue per browser
  app.use(express.json({ limit: '256kb' }));
  app.use(express.static(config.publicDir));
  app.use('/shared', express.static(config.sharedDir));

  app.use('/api/jobs', jobsRouter({ jobs, providers }));
  app.use('/api', mediaRouter({ providers }), systemRouter({ tools, instagramCookies, server: isServer, login: Boolean(password) }));
  app.use('/api', () => {
    throw notFound('Rota não encontrada.');
  });

  app.use(errorHandler);
  return app;
}
