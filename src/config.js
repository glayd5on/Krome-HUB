import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const osFolder = { darwin: 'mac', win32: 'win' }[process.platform] ?? process.platform;
const env = process.env;

export const config = Object.freeze({
  /**
   * Locally only this machine can reach the HUB — it holds your Instagram
   * session. On a server (HOST=0.0.0.0) HUB_PASSWORD is required instead.
   */
  host: env.HOST || '127.0.0.1',
  port: Number(env.PORT) || 3000,
  /** When set, the HUB asks for this password instead of accepting only this machine. */
  password: env.HUB_PASSWORD || null,

  publicDir: path.join(rootDir, 'public'),
  sharedDir: path.join(rootDir, 'shared'),
  /** Node.js, FFmpeg and yt-dlp shipped with the app for this computer (scripts/baixar-ferramentas.sh). */
  bundledToolsDir: path.join(rootDir, 'bin', `${osFolder}-${process.arch}`),
  /** Personal data (the Instagram session); a persistent volume on the server. */
  instagramCookiesFile: path.join(path.resolve(rootDir, env.DATA_DIR || 'data'), 'instagram-cookies.txt'),
  /** Per-job scratch space; wiped on startup and shutdown. */
  workDir: path.join(os.tmpdir(), 'krome-hub'),

  jobs: Object.freeze({
    concurrency: 2,
    /** Finished files stay available for re-download for this long. */
    retentionMs: 60 * 60 * 1000,
  }),

  metadataTtlMs: 10 * 60 * 1000,
});
