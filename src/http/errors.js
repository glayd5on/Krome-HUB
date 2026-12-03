/** An error whose message is safe and useful to show to the user. */
export class HttpError extends Error {
  constructor(status, message, { code, cause } = {}) {
    super(message, { cause });
    this.name = 'HttpError';
    this.status = status;
    this.code = code;
  }
}

export const badRequest = (message, options) => new HttpError(400, message, options);
export const notFound = (message, options) => new HttpError(404, message, options);
export const upstreamError = (message, options) => new HttpError(502, message, options);

/** Final Express handler: every API error becomes `{ error, code }` JSON. */
export function errorHandler(error, req, res, next) {
  if (res.headersSent) return next(error);

  const status = error.status ?? 500;
  if (status >= 500) console.error(`[${req.method} ${req.originalUrl}]`, error);

  if (error.retryAfter) res.set('Retry-After', String(error.retryAfter));
  res.status(status).json({
    error: error.message || 'Erro inesperado.',
    code: error.code,
  });
}
