import { rm } from 'node:fs/promises';
import { encodeMp3 } from './ffmpeg.js';
import { writeTaggedMp3 } from './id3.js';

/**
 * Encodes the audio of `input` into a 320 kbps MP3 carrying proper ID3 tags,
 * optionally keeping only `section`.
 */
export async function createTaggedMp3({ input, output, tags, section, duration, signal, onProgress }) {
  const untagged = `${output}.untagged`;
  try {
    await encodeMp3(input, untagged, { section, signal, duration, onProgress });
    await writeTaggedMp3(untagged, output, tags);
  } finally {
    await rm(untagged, { force: true });
  }
}
