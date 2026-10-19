import { notFound } from '../../http/errors.js';
import { BROWSER_USER_AGENT, fetchWithTimeout, isHost, parseHttpUrl } from '../../lib/net.js';

const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;
const SONG_ID = new RegExp(`^${UUID.source}$`, 'i');

export const isSongId = (value) => SONG_ID.test(String(value ?? ''));
export const songUrl = (id) => `https://suno.com/song/${id.toLowerCase()}`;

/**
 * Recognises song, hook and short (suno.com/s/…) links, or a bare song id.
 * @returns {string | null} canonical link, or null when the input isn't Suno
 */
export function normalizeSunoUrl(input) {
  const text = String(input ?? '').trim();
  if (isSongId(text)) return songUrl(text);

  const url = parseHttpUrl(text);
  if (!url || !(isHost(url, 'suno.com') || isHost(url, 'suno.ai'))) return null;

  const shortCode = /^\/s\/([\w-]+)/.exec(url.pathname)?.[1];
  if (shortCode) return `https://suno.com/s/${shortCode}`;

  const id = UUID.exec(url.pathname)?.[0];
  return id ? songUrl(id) : null;
}

/** The song id of a canonical song link; null for short links. */
export function songIdOf(canonicalUrl) {
  return /\/song\/([0-9a-f-]{36})$/.exec(canonicalUrl)?.[1] ?? null;
}

/** Follows a suno.com/s/… short link to the id of the song it points to. */
export async function resolveShortLink(shortUrl) {
  const response = await fetchWithTimeout(shortUrl, {
    redirect: 'manual',
    headers: { 'User-Agent': BROWSER_USER_AGENT },
  });
  const id = UUID.exec(response.headers.get('location') ?? '')?.[0]
    ?? UUID.exec(await response.text())?.[0];

  if (!id) throw notFound('Não foi possível abrir este link curto do Suno.');
  return id.toLowerCase();
}
