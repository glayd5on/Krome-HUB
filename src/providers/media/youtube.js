import { isHost, parseHttpUrl } from '../../lib/net.js';

const VIDEO_ID = /^[\w-]{11}$/;
const VIDEO_PATH = /^\/(?:shorts|live|embed|v)\/([\w-]{11})/;

/** @type {import('./createMediaProvider.js').MediaPlatform} */
export const youtube = {
  id: 'youtube',
  label: 'YouTube',
  // Best video + best audio, merged. Resolution-first sorting keeps 4K even when it's VP9/AV1 only.
  videoFormat: 'bv*+ba/b',

  /** Watch, Shorts, live, embed, youtu.be and music.youtube.com links. */
  normalizeUrl(input) {
    const url = parseHttpUrl(input);
    if (!url) return null;

    let id = null;
    if (url.hostname === 'youtu.be') {
      id = url.pathname.slice(1);
    } else if (isHost(url, 'youtube.com') || isHost(url, 'youtube-nocookie.com')) {
      id = url.searchParams.get('v') ?? VIDEO_PATH.exec(url.pathname)?.[1];
    }
    return id && VIDEO_ID.test(id) ? `https://www.youtube.com/watch?v=${id}` : null;
  },
};
