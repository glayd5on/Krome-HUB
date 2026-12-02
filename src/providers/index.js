import { badRequest } from '../http/errors.js';
import { createMediaProvider } from './media/createMediaProvider.js';
import { instagram } from './media/instagram.js';
import { pinterest } from './media/pinterest.js';
import { tiktok } from './media/tiktok.js';
import { youtube } from './media/youtube.js';
import { createSunoProvider } from './suno/index.js';

/**
 * A provider owns one platform: it recognises its links, resolves them into
 * metadata for the page and turns them into downloadable files.
 *
 * @typedef {object} Provider
 * @property {string} id                  'suno' | 'youtube' | 'instagram' | 'tiktok' | 'pinterest'
 * @property {string} label
 * @property {string[]} formats           formats `download` can produce
 * @property {boolean} supportsSections   whether it can download a time window
 * @property {(input: string) => string | null} normalizeUrl  canonical link, or null if not ours
 * @property {(url: string) => Promise<object>} resolve
 * @property {(url: string, options: DownloadOptions, task: import('../jobs/JobQueue.js').Task) => Promise<DownloadResult>} download
 *
 * @typedef {object} DownloadOptions
 * @property {string} format
 * @property {'original' | 'edit'} mode
 * @property {{ start: number, end: number | null } | null} section
 *
 * @typedef {object} DownloadResult
 * @property {string} filePath   inside the job's work directory
 * @property {string} fileName   name the browser saves it as
 */

export function createProviders({ metadataTtlMs, instagramCookies }) {
  const providers = [
    createSunoProvider({ metadataTtlMs }),
    createMediaProvider(youtube, { metadataTtlMs }),
    createMediaProvider(instagram, { metadataTtlMs, cookiesFile: instagramCookies.path }),
    createMediaProvider(tiktok, { metadataTtlMs }),
    createMediaProvider(pinterest, { metadataTtlMs }),
  ];
  const byId = new Map(providers.map((provider) => [provider.id, provider]));

  return {
    get: (id) => byId.get(id),

    /** Finds the provider that owns a link and returns the link in canonical form. */
    match(input) {
      for (const provider of providers) {
        const url = provider.normalizeUrl(input);
        if (url) return { provider, url };
      }
      throw badRequest('Link não reconhecido. Cole um link do Suno, YouTube, Instagram, TikTok ou Pinterest.');
    },
  };
}
