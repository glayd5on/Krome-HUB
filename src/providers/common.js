import { readFile } from 'node:fs/promises';
import { notFound } from '../http/errors.js';
import { buildFileName } from '../lib/filenames.js';
import { downloadAsJpeg } from '../media/images.js';

/** "Título - Autor (tag).ext" for any resolved media. */
export function mediaFileName(media, extension, tags = []) {
  return buildFileName({ title: media.title, author: media.author, tags, extension });
}

/**
 * For nice-to-have steps (a cover inside a ZIP, say): failures resolve to
 * null instead of failing the whole download — unless the job was canceled.
 */
export async function optional(promise, signal) {
  try {
    return await promise;
  } catch (error) {
    if (signal?.aborted) throw error;
    return null;
  }
}

/** The cover/thumbnail as a JPEG. Downloaded once per job, however many steps need it. */
export function downloadCover(media, task) {
  return task.once('cover', async () => {
    if (!media.thumbnail) throw notFound('Este conteúdo não tem capa.');
    const filePath = task.file('capa.jpg');
    await downloadAsJpeg(media.thumbnail, filePath, { signal: task.signal });
    return { filePath, fileName: mediaFileName(media, 'jpg', ['capa']) };
  });
}

/** Cover bytes for embedding in MP3 tags, or null when there is no usable cover. */
export async function coverBytes(media, task) {
  const cover = await optional(downloadCover(media, task), task.signal);
  return cover && readFile(cover.filePath);
}
