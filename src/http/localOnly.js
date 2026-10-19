import { HttpError } from './errors.js';

/**
 * The HUB is a single-user desktop tool, so it only talks to pages it served
 * itself: requests must be addressed to this machine (blocks DNS rebinding)
 * and cross-site requests are refused (blocks other sites from, say,
 * replacing your Instagram cookies while you browse).
 */
export function localOnly() {
  return (req, res, next) => {
    const port = req.socket.localPort;
    const allowedHosts = [`localhost:${port}`, `127.0.0.1:${port}`];

    if (!allowedHosts.includes(req.headers.host)) {
      return next(new HttpError(403, 'Host não permitido.'));
    }

    const { origin } = req.headers;
    if (origin && !allowedHosts.some((host) => origin === `http://${host}`)) {
      return next(new HttpError(403, 'Origem não permitida.'));
    }

    next();
  };
}
