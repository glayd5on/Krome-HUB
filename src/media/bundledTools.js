import { existsSync } from 'node:fs';
import { stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { runProcess } from '../lib/process.js';

const YT_DLP_UPDATE_EVERY_MS = 7 * 24 * 60 * 60 * 1000;
const MARKER = '.yt-dlp-atualizado';

/**
 * Puts the tools shipped in bin/<os>-<arch> (Node.js, FFmpeg, ffprobe,
 * yt-dlp) first on the PATH, so the hub runs on a computer where nothing is
 * installed. Child processes inherit it: yt-dlp finds FFmpeg there, and the
 * Node.js it uses for YouTube.
 *
 * @returns {boolean} whether this computer is using the bundled tools
 */
export function useBundledTools(directory, env = process.env) {
  if (!existsSync(directory)) return false;
  env.PATH = [directory, env.PATH].filter(Boolean).join(path.delimiter);
  return true;
}

/**
 * YouTube changes often and old yt-dlp versions stop working, so the bundled
 * copy updates itself (yt-dlp -U, from its official releases) at most once a
 * week. Offline or failed updates are ignored: the current version keeps working.
 *
 * @returns {Promise<string | null>} yt-dlp's report, or null when it didn't run
 */
export async function refreshBundledYtDlp(directory, { now = Date.now(), run = runProcess } = {}) {
  const marker = path.join(directory, MARKER);
  try {
    if (now - (await stat(marker)).mtimeMs < YT_DLP_UPDATE_EVERY_MS) return null;
  } catch {
    // Never checked yet.
  }

  try {
    const { stdout } = await run('yt-dlp', ['-U'], { signal: AbortSignal.timeout(60_000) });
    await writeFile(marker, new Date(now).toISOString());
    return stdout.trim().split(/\r?\n/).at(-1) ?? '';
  } catch {
    return null;
  }
}
