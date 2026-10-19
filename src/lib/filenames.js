const FORBIDDEN_CHARACTERS = /[<>:"/\\|?*\u0000-\u001f\u007f]/g;
const RESERVED_WINDOWS_NAMES = /^(con|prn|aux|nul|com\d|lpt\d)$/i;

/**
 * Makes arbitrary text safe to use as a file name on Windows, macOS and
 * Linux. Unicode is kept, so titles in Japanese, Arabic or with emoji survive.
 */
export function toSafeFileName(text, { maxLength = 120, fallback = 'krome' } = {}) {
  const cleaned = String(text ?? '')
    .normalize('NFC')
    .replace(FORBIDDEN_CHARACTERS, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  // Spread into code points so emoji are never cut in half.
  const truncated = [...cleaned].slice(0, maxLength).join('').replace(/[\s.]+$/, '');
  if (!truncated) return fallback;
  return RESERVED_WINDOWS_NAMES.test(truncated) ? `_${truncated}` : truncated;
}

/** "Título - Autor (1080p) (H.264).mp4" — empty parts and tags are skipped. */
export function buildFileName({ title, author, tags = [], extension }) {
  const stem = toSafeFileName([title, author].filter(Boolean).join(' - '));
  const suffix = tags.filter(Boolean).map((tag) => ` (${toSafeFileName(tag)})`).join('');
  return `${stem}${suffix}.${extension}`;
}

/** File-name friendly label for a trim window: "trecho 1m05s-2m30s". */
export function sectionTag(section) {
  if (!section) return null;
  const end = section.end === null ? 'fim' : compactDuration(section.end);
  return `trecho ${compactDuration(section.start)}-${end}`;
}

function compactDuration(totalSeconds) {
  const seconds = Math.round(totalSeconds);
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const pad = (number) => String(number).padStart(2, '0');
  return `${hours ? `${hours}h${pad(minutes)}` : minutes}m${pad(seconds % 60)}s`;
}
