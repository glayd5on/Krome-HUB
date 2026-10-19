import { createWriteStream } from 'node:fs';
import { pipeline } from 'node:stream/promises';
import { ZipArchive } from 'archiver';

/**
 * Streams entries into a ZIP file on disk, so memory use stays flat even
 * for 4K videos. Media is already compressed, so entries are stored as-is.
 *
 * @param {string} outputPath
 * @param {Array<{ name: string, path?: string, content?: string | Buffer }>} entries
 */
export async function writeZip(outputPath, entries) {
  const archive = new ZipArchive({ store: true });
  const written = pipeline(archive, createWriteStream(outputPath));

  for (const { name, path, content } of entries) {
    if (path) archive.file(path, { name });
    else archive.append(content, { name });
  }

  // Errors surface through the pipeline, so wait on both together.
  await Promise.all([archive.finalize(), written]);
}
