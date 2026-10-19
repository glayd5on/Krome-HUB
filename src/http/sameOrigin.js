import { HttpError } from './errors.js';

/**
 * On a server, refuses requests sent by pages from another site: the Origin
 * must match the Host the page was served from. Keeps other sites from using
 * the HUB or replacing the Instagram cookies through a visitor's browser.
 */
export function sameOrigin() {
  return (req, res, next) => {
    const { origin } = req.headers;
    if (origin === undefined) return next();

    let originHost = null;
    try {
      originHost = new URL(origin).host;
    } catch {
      // "null" and other opaque origins.
    }
    if (originHost !== req.headers.host) return next(new HttpError(403, 'Origem não permitida.'));
    next();
  };
}
