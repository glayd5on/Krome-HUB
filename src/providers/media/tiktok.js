import { isHost, parseHttpUrl } from '../../lib/net.js';
import { titleFromCaption } from './createMediaProvider.js';

const VIDEO_PATH = /^\/@([\w.-]+)\/video\/(\d+)/;
const SHORT_HOSTS = new Set(['vm.tiktok.com', 'vt.tiktok.com']);

/** @type {import('./createMediaProvider.js').MediaPlatform} */
export const tiktok = {
  id: 'tiktok',
  label: 'TikTok',
  videoFormat: 'b/bv*+ba',
  titleOf: titleFromCaption,

  /** Full video links, plus vm./vt.tiktok.com and tiktok.com/t/ short links (yt-dlp follows those). */
  normalizeUrl(input) {
    const url = parseHttpUrl(input);
    if (!url || !isHost(url, 'tiktok.com')) return null;

    const [, user, videoId] = VIDEO_PATH.exec(url.pathname) ?? [];
    if (videoId) return `https://www.tiktok.com/@${user}/video/${videoId}`;

    const isShortLink = SHORT_HOSTS.has(url.hostname) || /^\/t\/\w+/.test(url.pathname);
    return isShortLink ? `https://${url.hostname}${url.pathname}` : null;
  },
};
