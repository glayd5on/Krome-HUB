import { runProcess } from '../lib/process.js';

const TOOLS = {
  ffmpeg: { command: 'ffmpeg', args: ['-version'], version: /ffmpeg version n?(\d[\w.]*)/ },
  ytDlp: { command: 'yt-dlp', args: ['--version'], version: /^(\S+)/ },
};

/**
 * Detects the external tools the HUB drives.
 * @returns {Promise<{ ffmpeg: string | null, ytDlp: string | null }>} versions; null when missing
 */
export async function detectTools() {
  const entries = await Promise.all(Object.entries(TOOLS).map(async ([name, tool]) => {
    try {
      const { stdout } = await runProcess(tool.command, tool.args);
      return [name, tool.version.exec(stdout.trim())?.[1] ?? 'desconhecida'];
    } catch {
      return [name, null];
    }
  }));
  return Object.fromEntries(entries);
}
