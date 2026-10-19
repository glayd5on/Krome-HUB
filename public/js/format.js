export { describeSection, formatTimecode, parseSection, resolutionLabel } from '../shared/format.js';

const compactNumber = new Intl.NumberFormat('pt-BR', { notation: 'compact', maximumFractionDigits: 1 });
const BYTE_UNITS = ['B', 'KB', 'MB', 'GB', 'TB'];

/** 23401110 → "23,4 mi". */
export function formatCount(value) {
  return compactNumber.format(value ?? 0);
}

/** 5_452_595 → "5,2 MB". */
export function formatBytes(bytes) {
  if (!bytes) return '0 B';
  const exponent = Math.min(BYTE_UNITS.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  const value = bytes / 1024 ** exponent;
  return `${value.toLocaleString('pt-BR', { maximumFractionDigits: value < 10 ? 1 : 0 })} ${BYTE_UNITS[exponent]}`;
}
