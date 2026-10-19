/**
 * Formatting helpers shared by the server and the browser
 * (served to the page at /shared/format.js). Keep this file dependency-free.
 */

/**
 * Parses "75", "1:15" or "1:02:03.5" into seconds.
 * Blank input means "not set" and returns null.
 */
export function parseTimecode(value) {
  const text = String(value ?? '').trim().replace(',', '.');
  if (!text) return null;

  const parts = text.split(':');
  const lastIndex = parts.length - 1;
  const isWellFormed = parts.length <= 3 && parts.every((part, index) =>
    (index === lastIndex ? /^\d+(\.\d+)?$/ : /^\d+$/).test(part));
  const numbers = parts.map(Number);

  if (!isWellFormed || numbers.slice(1).some((number) => number >= 60)) {
    throw new RangeError(`Tempo inválido: "${value}". Use segundos, m:ss ou h:mm:ss.`);
  }
  return numbers.reduce((total, number) => total * 60 + number, 0);
}

/** Formats seconds as "m:ss" or "h:mm:ss". */
export function formatTimecode(totalSeconds) {
  const seconds = Math.max(0, Math.round(Number(totalSeconds) || 0));
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const pad = (number) => String(number).padStart(2, '0');
  return hours
    ? `${hours}:${pad(minutes)}:${pad(seconds % 60)}`
    : `${minutes}:${pad(seconds % 60)}`;
}

/**
 * Validates an optional trim window. Returns null when nothing is trimmed,
 * otherwise `{ start, end }` in seconds, where `end: null` means "until the end".
 */
export function parseSection({ start, end } = {}) {
  const from = parseTimecode(start) ?? 0;
  const to = parseTimecode(end);

  if (to !== null && to <= from) {
    throw new RangeError('O fim do trecho precisa vir depois do início.');
  }
  return from === 0 && to === null ? null : { start: from, end: to };
}

/** "0:05 – 0:09", or "0:05 até o fim". */
export function describeSection({ start, end }) {
  return end === null
    ? `${formatTimecode(start)} até o fim`
    : `${formatTimecode(start)} – ${formatTimecode(end)}`;
}

/** Human label for a video resolution, based on its short side ("4K", "1080p"). */
export function resolutionLabel(width, height) {
  const shortSide = Math.min(width || Infinity, height || Infinity);
  if (!Number.isFinite(shortSide)) return null;
  if (shortSide >= 2160) return '4K';
  return `${shortSide}p`;
}
