import { writeFile } from 'node:fs/promises';
import { notFound } from '../../http/errors.js';
import { downloadToFile } from '../../lib/net.js';
import { TtlCache } from '../../lib/TtlCache.js';
import { createTaggedMp3 } from '../../media/audio.js';
import { encodeWav } from '../../media/ffmpeg.js';
import { writeZip } from '../../media/zip.js';
import { coverBytes, downloadCover, mediaFileName, optional } from '../common.js';
import { decryptSunoAudio } from './decryptor.js';
import { fetchSongMetadata } from './metadata.js';
import { isSongId, normalizeSunoUrl, resolveShortLink, songIdOf } from './urls.js';

/** @returns {import('../index.js').Provider & { loadAudio: (id: string) => Promise<Buffer> }} */
export function createSunoProvider({ metadataTtlMs }) {
  const songs = new TtlCache({ ttlMs: metadataTtlMs, maxEntries: 200 });
  const decryptedAudio = new TtlCache({ ttlMs: metadataTtlMs, maxEntries: 20 });

  async function resolve(url) {
    const id = songIdOf(url) ?? await resolveShortLink(url);
    return songs.getOrCreate(id, () => fetchSongMetadata(id));
  }

  /** Decrypted M4A bytes, shared by the in-page player and every download format. */
  function loadAudio(id) {
    if (!isSongId(id)) throw notFound('Música não encontrada.');
    const songId = id.toLowerCase();
    return decryptedAudio.getOrCreate(songId, () => decryptSunoAudio(songId));
  }

  const recipes = createRecipes(loadAudio);

  return {
    id: 'suno',
    label: 'Suno AI',
    formats: Object.keys(recipes),
    supportsSections: false,
    normalizeUrl: normalizeSunoUrl,
    resolve,
    loadAudio,

    async download(url, { format }, task) {
      task.setStage('resolving');
      const song = await resolve(url);
      task.describe(song);
      return recipes[format](song, task);
    },
  };
}

function createRecipes(loadAudio) {
  const sourceAudio = (song, task) => task.once('source-audio', async () => {
    task.setStage('decrypting');
    const filePath = task.file('original.m4a');
    await writeFile(filePath, await loadAudio(song.id));
    return filePath;
  });

  const recipes = {
    async audio(song, task) {
      const input = await sourceAudio(song, task);
      const tags = {
        title: song.title,
        artist: song.author,
        album: 'Suno AI',
        genre: song.tags.join(', '),
        lyrics: song.lyrics,
        comment: song.url,
        cover: await coverBytes(song, task),
      };

      task.setStage('encoding');
      const filePath = task.file('audio.mp3');
      await createTaggedMp3({
        input, output: filePath, tags, duration: song.duration, signal: task.signal, onProgress: task.setProgress,
      });
      return { filePath, fileName: mediaFileName(song, 'mp3') };
    },

    async wav(song, task) {
      const input = await sourceAudio(song, task);
      task.setStage('encoding');
      const filePath = task.file('audio.wav');
      await encodeWav(input, filePath, { duration: song.duration, signal: task.signal, onProgress: task.setProgress });
      return { filePath, fileName: mediaFileName(song, 'wav') };
    },

    async m4a(song, task) {
      return { filePath: await sourceAudio(song, task), fileName: mediaFileName(song, 'm4a') };
    },

    async video(song, task) {
      if (!song.videoUrl) throw notFound('Esta música não tem vídeo.');
      task.setStage('downloading');
      const filePath = task.file('video.mp4');
      await downloadToFile(song.videoUrl, filePath, { signal: task.signal, onProgress: task.setProgress });
      return { filePath, fileName: mediaFileName(song, 'mp4') };
    },

    thumb: downloadCover,

    async lyrics(song, task) {
      if (!song.lyrics) throw notFound('Esta música não tem letra.');
      const filePath = task.file('letra.txt');
      await writeFile(filePath, `${song.title}\n${song.author}\n\n${song.lyrics}\n`);
      return { filePath, fileName: mediaFileName(song, 'txt', ['letra']) };
    },

    async zip(song, task) {
      const files = [
        await recipes.audio(song, task),
        await optional(downloadCover(song, task), task.signal),
        song.lyrics && await recipes.lyrics(song, task),
        song.videoUrl && await optional(recipes.video(song, task), task.signal),
      ].filter(Boolean);

      task.setStage('packaging');
      const filePath = task.file('pacote.zip');
      await writeZip(filePath, files.map((file) => ({ path: file.filePath, name: file.fileName })));
      return { filePath, fileName: mediaFileName(song, 'zip') };
    },
  };

  return recipes;
}
