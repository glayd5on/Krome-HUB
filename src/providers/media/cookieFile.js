import { access, mkdir, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { badRequest } from '../../http/errors.js';

const ONE_YEAR_SECONDS = 365 * 24 * 60 * 60;

/**
 * A Netscape cookies.txt that yt-dlp reads to fetch content behind a login.
 * Accepts either a cookies.txt export or a raw browser "Cookie:" header.
 */
export function createCookieFile({ filePath, domain, requiredCookie }) {
  return {
    /** The file path when a session is configured, otherwise null. */
    async path() {
      try {
        await access(filePath);
        return filePath;
      } catch {
        return null;
      }
    },

    async status() {
      const info = await stat(filePath).catch(() => null);
      return { configured: Boolean(info), updatedAt: info?.mtime ?? null };
    },

    async save(raw) {
      const text = String(raw ?? '').trim();
      if (!text) throw badRequest('Cole os cookies antes de salvar.');

      const isCookiesTxt = /^#.*cookie file/im.test(text) || text.includes('\t');
      const content = isCookiesTxt ? text : headerToCookiesTxt(text, domain);
      if (!new RegExp(`\\b${requiredCookie}\\b`).test(content)) {
        throw badRequest(`Esses cookies não têm "${requiredCookie}". Entre na sua conta e copie de novo.`);
      }

      await mkdir(path.dirname(filePath), { recursive: true });
      await writeFile(filePath, `${content}\n`, { mode: 0o600 });
    },

    async clear() {
      await rm(filePath, { force: true });
    },
  };
}

/** "a=1; b=2" → one tab-separated cookies.txt line per cookie. */
function headerToCookiesTxt(header, domain) {
  const expires = Math.floor(Date.now() / 1000) + ONE_YEAR_SECONDS;
  const lines = header
    .replace(/^cookie:\s*/i, '')
    .split(';')
    .map((pair) => pair.trim())
    .filter((pair) => pair.includes('='))
    .map((pair) => {
      const separator = pair.indexOf('=');
      const name = pair.slice(0, separator).trim();
      const value = pair.slice(separator + 1).trim();
      return [`.${domain}`, 'TRUE', '/', 'TRUE', expires, name, value].join('\t');
    });

  return ['# Netscape HTTP Cookie File', '# Gerado pelo Hub do Editor', ...lines].join('\n');
}
