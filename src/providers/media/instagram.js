import { badRequest } from '../../http/errors.js';
import { BROWSER_USER_AGENT, fetchWithTimeout, isHost, parseHttpUrl } from '../../lib/net.js';
import { titleFromCaption } from './createMediaProvider.js';

const MEDIA_PATH = /^\/(?:[\w.]+\/)?(reels?|p|tv)\/([\w-]+)/;
const SHARE_PATH = /^\/share\/(?:reels?|p|r)\/[\w-]+/;

/** @type {import('./createMediaProvider.js').MediaPlatform} */
export const instagram = {
  id: 'instagram',
  label: 'Instagram',
  // The progressive MP4 is Instagram's highest-bitrate H.264 encode; the DASH
  // streams are a lower-bitrate VP9 ladder at the same resolution.
  videoFormat: 'b/bv*+ba',
  titleOf: titleFromCaption,

  /** Reel, post and IGTV links (with or without the profile segment), plus share links. */
  normalizeUrl(input) {
    const url = parseHttpUrl(input);
    if (!url || !isHost(url, 'instagram.com')) return null;
    if (SHARE_PATH.test(url.pathname)) return `https://www.instagram.com${url.pathname}`;

    const [, kind, code] = MEDIA_PATH.exec(url.pathname) ?? [];
    if (!code) return null;
    const canonicalKind = kind.startsWith('reel') ? 'reel' : kind;
    return `https://www.instagram.com/${canonicalKind}/${code}/`;
  },

  /** Share links (instagram.com/share/…) redirect to the real post; yt-dlp needs that one. */
  async expandUrl(url) {
    if (!SHARE_PATH.test(new URL(url).pathname)) return url;

    const response = await fetchWithTimeout(url, { headers: { 'User-Agent': BROWSER_USER_AGENT } });
    const landing = new URL(response.url);
    // Logged-out visitors land on the login page, with the post in `?next=`.
    const next = landing.searchParams.get('next');
    const target = instagram.normalizeUrl(next ? new URL(next, landing).href : landing.href);

    if (!target || SHARE_PATH.test(new URL(target).pathname)) {
      throw badRequest('Não foi possível abrir este link de compartilhamento. Abra o Reel e copie o link dele.');
    }
    return target;
  },
};
