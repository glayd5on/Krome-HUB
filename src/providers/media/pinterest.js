import { badRequest } from '../../http/errors.js';
import { fetchWithTimeout, parseHttpUrl } from '../../lib/net.js';

const PIN_HOST = /^(?:[\w-]+\.)?pinterest\.(?:com|com\.br|ca|fr|de|es|it|pt|co|co\.uk|com\.au|com\.mx)$/;
const PIN_PATH = /^\/pin\/(?:[\w-]+--)?(\d+)(?:\/sent)?\/?$/;
const SHORT_PATH = /^\/[a-z\d]+\/?$/i;
const REDIRECTS = new Set([301, 302, 303, 307, 308]);

/** @type {import('./createMediaProvider.js').MediaPlatform} */
export const pinterest = {
  id: 'pinterest',
  label: 'Pinterest',
  videoFormat: 'b/bv*+ba/bv',
  allowImages: true,

  normalizeUrl(input) {
    const url = parseHttpUrl(input);
    if (!url || url.username || url.password || url.port) return null;
    if (url.hostname === 'pin.it' && SHORT_PATH.test(url.pathname)) {
      return `https://pin.it${url.pathname.replace(/\/$/, '')}`;
    }
    const id = PIN_HOST.test(url.hostname) && PIN_PATH.exec(url.pathname)?.[1];
    return id ? `https://www.pinterest.com/pin/${id}/` : null;
  },

  async expandUrl(url) {
    // Follow only pin.it hops. For a full Pin, hand the canonical URL to yt-dlp.
    for (let hops = 0; url.startsWith('https://pin.it/') && hops < 3; hops += 1) {
      const response = await fetchWithTimeout(url, { redirect: 'manual', timeoutMs: 5_000 });
      const location = response.headers.get('location');
      await response.body?.cancel();
      if (!REDIRECTS.has(response.status) || !location) break;
      const target = URL.parse(location, url);
      const normalized = target && pinterest.normalizeUrl(target.href);
      if (!normalized) break;
      url = normalized;
    }
    if (url.startsWith('https://www.pinterest.com/pin/')) return url;
    throw badRequest('Não foi possível abrir o link curto do Pinterest. Abra o Pin e copie o link completo.');
  },
};
