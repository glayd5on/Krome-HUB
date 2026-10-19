import { createWriteStream } from 'node:fs';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { HttpError, upstreamError } from '../http/errors.js';

export const BROWSER_USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36';

const DEFAULT_TIMEOUT_MS = 20_000;

/**
 * Parses user input as an http(s) URL. Scheme-less links such as
 * "youtu.be/abc" are accepted; anything else returns null.
 */
export function parseHttpUrl(input) {
  const text = String(input ?? '').trim();
  if (!text) return null;
  try {
    const url = new URL(/^[a-z][a-z\d+.-]*:\/\//i.test(text) ? text : `https://${text}`);
    return url.protocol === 'https:' || url.protocol === 'http:' ? url : null;
  } catch {
    return null;
  }
}

/** True for the domain itself and any of its subdomains. */
export function isHost(url, domain) {
  return url.hostname === domain || url.hostname.endsWith(`.${domain}`);
}

/** fetch() with a timeout that also honours an optional caller signal. */
export async function fetchWithTimeout(url, { signal, timeoutMs = DEFAULT_TIMEOUT_MS, ...init } = {}) {
  const timeout = AbortSignal.timeout(timeoutMs);
  try {
    return await fetch(url, { ...init, signal: signal ? AbortSignal.any([signal, timeout]) : timeout });
  } catch (error) {
    if (error.name === 'TimeoutError') {
      throw new HttpError(504, `${new URL(url).hostname} não respondeu a tempo.`);
    }
    throw error;
  }
}

/** Like fetchWithTimeout, but non-2xx responses become user-facing errors. */
export async function fetchOk(url, options) {
  const response = await fetchWithTimeout(url, options);
  if (!response.ok) {
    throw upstreamError(`${new URL(url).hostname} respondeu HTTP ${response.status}.`);
  }
  return response;
}

/** Streams a remote file to disk, reporting progress when the size is known. */
export async function downloadToFile(url, filePath, { onProgress, ...options } = {}) {
  const response = await fetchOk(url, { timeoutMs: 10 * 60_000, ...options });
  const totalBytes = Number(response.headers.get('content-length')) || 0;
  let receivedBytes = 0;

  await pipeline(
    Readable.fromWeb(response.body),
    async function* reportProgress(source) {
      for await (const chunk of source) {
        receivedBytes += chunk.length;
        if (totalBytes) onProgress?.(receivedBytes / totalBytes);
        yield chunk;
      }
    },
    createWriteStream(filePath),
  );
}
