import path from 'node:path';
import { HttpError, upstreamError } from '../http/errors.js';
import { ProcessError, runProcess } from '../lib/process.js';
import { EDITABLE_AUDIO_ARGS, EDITABLE_VIDEO_ARGS } from './ffmpeg.js';

const COMMON_ARGS = ['--no-playlist', '--js-runtimes', 'node'];
const ENV = { PYTHONUTF8: '1' }; // keeps non-ASCII titles intact on Windows consoles
const YOUTUBE_PAUSE_MS = 2 * 60_000;
let youtubePausedUntil = 0;
const MARKER = '@krome:';

/** Extracts metadata without downloading anything. */
export async function probe(url, { cookiesFile, allowImages = false } = {}) {
  const { stdout } = await runYtDlp([
    '--dump-single-json', ...(allowImages ? ['--ignore-no-formats-error'] : []), ...cookieArgs(cookiesFile), url,
  ]);
  return JSON.parse(stdout);
}

/**
 * Downloads `url` into `outputDir` and reports byte progress across every
 * selected stream (YouTube serves video and audio as separate transfers).
 *
 * With a `section`, only that window is fetched. Cutting on the exact frame
 * requires re-encoding the clip, so it is encoded straight to H.264/AAC —
 * ready for editing.
 *
 * @returns {Promise<string>} path of the downloaded file
 */
export async function download(url, {
  outputDir, name, format, sort = [], section = null, cookiesFile, signal, onProgress,
}) {
  const progress = new TransferProgress();
  let filePath = null;

  await runYtDlp([
    '--newline', '--progress',
    '--progress-template', `download:${MARKER}progress %(info.format_id)s %(progress.downloaded_bytes)s %(progress.total_bytes,progress.total_bytes_estimate)s %(progress.speed)s`,
    '--print', `before_dl:${MARKER}parts %(requested_formats.:.{format_id,filesize,filesize_approx})j`,
    '--print', `after_move:${MARKER}file %(filepath)s`,
    '--format', format,
    ...(sort.length ? ['--format-sort', sort.join(',')] : []),
    '--merge-output-format', 'mp4',
    ...sectionArgs(section),
    ...cookieArgs(cookiesFile),
    '--output', path.join(outputDir, `${name}.%(ext)s`),
    url,
  ], {
    signal,
    onStdoutLine(line) {
      if (!line.startsWith(MARKER)) return;
      const [kind, payload] = splitOnce(line.slice(MARKER.length), ' ');

      if (kind === 'parts') progress.expect(JSON.parse(payload));
      else if (kind === 'file') filePath = payload;
      else if (kind === 'progress' && onProgress) {
        const { fraction, speed, eta } = progress.update(payload);
        onProgress(fraction, { speed, eta });
      }
    },
  });

  if (!filePath) throw upstreamError('O yt-dlp terminou sem gerar o arquivo.');
  return filePath;
}

/** Aggregates yt-dlp's per-stream progress lines into one overall figure. */
export class TransferProgress {
  #expectedBytes = new Map();
  #receivedBytes = new Map();

  /** Registers the streams yt-dlp is about to fetch (`requested_formats`). */
  expect(parts) {
    for (const part of parts ?? []) {
      this.#expectedBytes.set(part.format_id, part.filesize ?? part.filesize_approx ?? 0);
    }
  }

  /** @param {string} line "<format_id> <downloaded> <total> <speed>", "NA" when unknown */
  update(line) {
    const [formatId, downloaded, total, speed] = line.split(' ');
    const totalBytes = toNumber(total);
    if (totalBytes) this.#expectedBytes.set(formatId, totalBytes);
    this.#receivedBytes.set(formatId, toNumber(downloaded) ?? 0);

    const expected = sum(this.#expectedBytes.values());
    const received = sum(this.#receivedBytes.values());
    const remaining = Math.max(0, expected - received);
    const bytesPerSecond = toNumber(speed);

    return {
      fraction: expected ? Math.min(1, received / expected) : null,
      speed: bytesPerSecond,
      eta: bytesPerSecond ? remaining / bytesPerSecond : null,
    };
  }
}

const KNOWN_ERRORS = [
  {
    pattern: /no impersonate target is available/i,
    code: 'DEPENDENCY_MISSING',
    message: 'O TikTok exige o pacote curl_cffi no yt-dlp. Instale com: pip install -U "yt-dlp[default,curl-cffi]"',
  },
  {
    pattern: /login required|rate-?limit reached|not granting access|empty media response|checkpoint/i,
    code: 'AUTH_REQUIRED',
    message: 'O Instagram pediu login para este conteúdo. Configure sua sessão na aba Instagram.',
  },
  { pattern: /private video|video is private/i, message: 'Este vídeo é privado.' },
  { pattern: /video unavailable|has been removed/i, message: 'Vídeo indisponível ou removido.' },
  { pattern: /there is no video in this post/i, message: 'Este post é uma foto — o Hub do Editor baixa Reels e vídeos.' },
  { pattern: /unsupported url/i, message: 'Link não suportado.' },
];

async function runYtDlp(args, options = {}) {
  const youtube = /^(?:https:\/\/)(?:www\.)?youtube\.com\//i.test(args.at(-1));
  if (youtube && Date.now() < youtubePausedUntil) throw youtubePauseError();
  try {
    return await runProcess('yt-dlp', [...COMMON_ARGS, ...args], { ...options, env: ENV });
  } catch (error) {
    if (youtube && error instanceof ProcessError) {
      const botCheck = /confirm you.re not a bot/i.test(error.stderr);
      const rateLimited = /HTTP Error 429/i.test(error.stderr);
      // Record extractor signals without writing signed URLs or session values to logs.
      console.warn('[youtube]', {
        stage: args.includes('--dump-single-json') ? 'resolve' : 'download',
        exitCode: error.exitCode, node: process.version, botCheck, rateLimited,
        mentionsPoToken: /PO[ _-]?Token/i.test(error.stderr),
        mentionsJsChallenge: /JS challenge|javascript runtime|challenge solv/i.test(error.stderr),
      });
      if (botCheck || rateLimited) {
        youtubePausedUntil = Date.now() + YOUTUBE_PAUSE_MS;
        throw youtubePauseError();
      }
    }
    throw error instanceof ProcessError ? toUserError(error.stderr) : error;
  }
}

function youtubePauseError() {
  const seconds = Math.max(1, Math.ceil((youtubePausedUntil - Date.now()) / 1000));
  const error = new HttpError(429, `O YouTube limitou o acesso do Hub. Tente novamente em ${seconds} s.`, { code: 'YOUTUBE_PAUSED' });
  error.retryAfter = seconds;
  return error;
}

function toUserError(stderr) {
  const known = KNOWN_ERRORS.find(({ pattern }) => pattern.test(stderr));
  if (known) return upstreamError(known.message, { code: known.code });

  const lastError = stderr.split(/\r?\n/).findLast((line) => line.startsWith('ERROR:'));
  return upstreamError(lastError
    ? lastError.replace(/^ERROR:\s*(?:\[[^\]]+\]\s*[^:\s]+:\s*)?/, '')
    : 'O yt-dlp falhou sem informar o motivo.');
}

function sectionArgs(section) {
  if (!section) return [];
  return [
    '--download-sections', `*${section.start}-${section.end ?? 'inf'}`,
    '--force-keyframes-at-cuts',
    '--downloader-args', `ffmpeg_o:${[...EDITABLE_VIDEO_ARGS, ...EDITABLE_AUDIO_ARGS].join(' ')}`,
  ];
}

function cookieArgs(cookiesFile) {
  return cookiesFile ? ['--cookies', cookiesFile] : [];
}

function splitOnce(text, separator) {
  const index = text.indexOf(separator);
  return index === -1 ? [text, ''] : [text.slice(0, index), text.slice(index + separator.length)];
}

function toNumber(value) {
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function sum(values) {
  let total = 0;
  for (const value of values) total += value;
  return total;
}
