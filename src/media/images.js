import { rm, writeFile } from 'node:fs/promises';
import { fetchOk } from '../lib/net.js';
import { convertImageToJpeg } from './ffmpeg.js';

/** Downloads an image and guarantees a JPEG on disk — platforms often serve WebP. */
export async function downloadAsJpeg(url, outputPath, { signal } = {}) {
  const response = await fetchOk(url, { signal });
  const bytes = Buffer.from(await response.arrayBuffer());
  if (isJpeg(bytes)) return writeFile(outputPath, bytes);

  const sourcePath = `${outputPath}.source`;
  try {
    await writeFile(sourcePath, bytes);
    await convertImageToJpeg(sourcePath, outputPath, { signal });
  } finally {
    await rm(sourcePath, { force: true });
  }
}

function isJpeg(bytes) {
  return bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
}
