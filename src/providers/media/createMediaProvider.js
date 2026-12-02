import { badRequest } from '../../http/errors.js';
import { sectionTag } from '../../lib/filenames.js';
import { parseHttpUrl } from '../../lib/net.js';
import { TtlCache } from '../../lib/TtlCache.js';
import { createTaggedMp3 } from '../../media/audio.js';
import { convertToEditable, isEditable, probeMedia } from '../../media/ffmpeg.js';
import * as ytDlp from '../../media/ytDlp.js';
import { writeZip } from '../../media/zip.js';
import { describeSection, formatTimecode, resolutionLabel } from '../../../shared/format.js';
import { coverBytes, downloadCover, mediaFileName, optional } from '../common.js';

/**
 * yt-dlp format sorting per quality mode. Resolution always wins; in "edit"
 * mode H.264 is preferred among equal resolutions, and whatever still isn't
 * H.264 is converted afterwards — so 4K stays 4K.
 */
const QUALITY_SORT = {
  original: ['res', 'fps', 'acodec:aac'],
  edit: ['res', 'fps', 'vcodec:h264', 'acodec:aac'],
};
const AUDIO_FORMAT = 'ba/b';

/**
 * @typedef {object} MediaPlatform
 * @property {string} id
 * @property {string} label
 * @property {string} videoFormat                     yt-dlp `--format` for video downloads
 * @property {boolean} [allowImages]                  allow image-only results from the provider
 * @property {(input: string) => string | null} normalizeUrl
 * @property {(url: string) => Promise<string>} [expandUrl]  turns share links into canonical ones
 * @property {(info: object) => string} [titleOf]
 */

/**
 * Builds a provider for a platform downloaded through yt-dlp. Platforms only
 * differ in how links are recognised and which formats they prefer.
 *
 * @param {MediaPlatform} platform
 * @returns {import('../index.js').Provider}
 */
export function createMediaProvider(platform, { metadataTtlMs, cookiesFile = async () => null }) {
  const {
    id, label, videoFormat, normalizeUrl, allowImages = false,
    expandUrl = async (url) => url,
    titleOf = (info) => info.title,
  } = platform;
  const cache = new TtlCache({ ttlMs: metadataTtlMs, maxEntries: 200 });

  function resolve(url) {
    return cache.getOrCreate(url, async () => {
      const expanded = await expandUrl(url);
      const info = await ytDlp.probe(expanded, { cookiesFile: await cookiesFile(), allowImages });
      // Keep Pinterest Pins on their own page even when they embed another platform.
      return toMedia(info, allowImages ? expanded : (info.webpage_url ?? url));
    });
  }

  function toMedia(info, url) {
    if (info._type === 'playlist') {
      throw badRequest('Este link é um carrossel ou playlist. Abra o vídeo específico e cole o link dele.');
    }
    const imageOnly = allowImages && !info.formats?.length;
    if (imageOnly) {
      const image = parseHttpUrl(info.thumbnail);
      if (!image || image.protocol !== 'https:' || image.hostname !== 'i.pinimg.com' || image.port || image.username || image.password) {
        throw badRequest('Este Pin não tem vídeo nem imagem disponível para download.');
      }
    }
    return {
      provider: id,
      id: info.id,
      url,
      ...(imageOnly ? { imageOnly: true } : {}),
      title: imageOnly && /^Pinterest video #\d+$/.test(info.title)
        ? `Pin ${info.id}`
        : titleOf(info) || `${label} ${info.id}`,
      author: info.uploader ?? info.channel ?? info.creator ?? null,
      authorUrl: info.uploader_url ?? info.channel_url ?? null,
      description: info.description ?? '',
      duration: info.duration ?? null,
      thumbnail: info.thumbnail ?? null,
      width: info.width ?? null,
      height: info.height ?? null,
      fps: info.fps ?? null,
      views: info.view_count ?? null,
      likes: info.like_count ?? null,
    };
  }

  /** @returns {Promise<{ filePath: string, probe: object }>} */
  async function downloadVideo(media, { mode, section }, task) {
    task.setStage(section ? 'trimming' : 'downloading');
    const downloaded = await ytDlp.download(media.url, {
      outputDir: task.workDir,
      name: 'video',
      format: videoFormat,
      sort: QUALITY_SORT[mode],
      section,
      cookiesFile: await cookiesFile(),
      signal: task.signal,
      onProgress: task.setProgress,
    });

    const probe = await probeMedia(downloaded, { signal: task.signal });
    if (mode !== 'edit' || isEditable(probe)) return { filePath: downloaded, probe };

    task.setStage('transcoding');
    const filePath = task.file('video-h264.mp4');
    await convertToEditable(downloaded, filePath, probe, { signal: task.signal, onProgress: task.setProgress });
    return { filePath, probe };
  }

  /**
   * MP3 from `input`, tagged and with cover art. `trim` means `input` is the
   * full-length source and `section` still has to be cut out while encoding.
   */
  async function encodeAudio(media, input, { section, trim }, task) {
    const tags = {
      title: media.title,
      artist: media.author,
      album: label,
      comment: media.url,
      cover: await coverBytes(media, task),
    };

    task.setStage('encoding');
    const filePath = task.file('audio.mp3');
    await createTaggedMp3({
      input,
      output: filePath,
      tags,
      section: trim ? section : null,
      duration: section ? (section.end ?? media.duration) - section.start : media.duration,
      signal: task.signal,
      onProgress: task.setProgress,
    });
    return { filePath, fileName: mediaFileName(media, 'mp3', [sectionTag(section)]) };
  }

  const recipes = {
    async video(media, options, task) {
      const { filePath, probe } = await downloadVideo(media, options, task);
      const tags = [
        resolutionLabel(probe.video?.width, probe.video?.height),
        options.mode === 'edit' && 'H.264',
        sectionTag(options.section),
      ];
      return { filePath, fileName: mediaFileName(media, 'mp4', tags) };
    },

    /** Audio is light, so the whole track is fetched and any trim happens while encoding — sample-accurate. */
    async audio(media, { section }, task) {
      task.setStage('downloading');
      const input = await ytDlp.download(media.url, {
        outputDir: task.workDir,
        name: 'audio-source',
        format: AUDIO_FORMAT,
        cookiesFile: await cookiesFile(),
        signal: task.signal,
        onProgress: task.setProgress,
      });
      return encodeAudio(media, input, { section, trim: true }, task);
    },

    thumb: (media, options, task) => downloadCover(media, task),

    /** Video + MP3 (extracted from that same video, not downloaded twice) + cover + info. */
    async zip(media, options, task) {
      const video = await recipes.video(media, options, task);
      const audio = video.probe.audio && await encodeAudio(media, video.filePath, { section: options.section, trim: false }, task);
      const cover = await optional(downloadCover(media, task), task.signal);

      task.setStage('packaging');
      const filePath = task.file('pacote.zip');
      await writeZip(filePath, [
        { path: video.filePath, name: video.fileName },
        audio && { path: audio.filePath, name: audio.fileName },
        cover && { path: cover.filePath, name: cover.fileName },
        { name: 'info.txt', content: describeDownload(media, options) },
      ].filter(Boolean));
      return { filePath, fileName: mediaFileName(media, 'zip', [sectionTag(options.section)]) };
    },
  };

  return {
    id,
    label,
    formats: Object.keys(recipes),
    supportsSections: true,
    normalizeUrl,
    resolve,

    async download(url, options, task) {
      task.setStage('resolving');
      const media = await resolve(url);
      task.describe(media);
      if (media.imageOnly && options.format !== 'thumb') {
        throw badRequest('Este Pin é uma imagem. Escolha o formato Imagem/Capa (JPG).');
      }
      const section = fitSection(options.section, media.duration);
      return recipes[options.format](media, { ...options, section }, task);
    },
  };
}

/** Captions make better titles than yt-dlp's generic "Video by user". */
export function titleFromCaption(info) {
  const firstLine = info.description?.split('\n').map((line) => line.trim()).find(Boolean);
  return firstLine ? [...firstLine].slice(0, 100).join('') : info.title;
}

/** Validates the trim window against the real duration; an end past the video means "until the end". */
function fitSection(section, duration) {
  if (!section || !duration) return section;
  if (section.start >= duration) {
    throw badRequest(`O trecho começa em ${formatTimecode(section.start)}, mas o vídeo tem ${formatTimecode(duration)}.`);
  }
  if (section.end === null || section.end < duration) return section;
  return section.start > 0 ? { ...section, end: null } : null;
}

function describeDownload(media, { mode, section }) {
  return [
    `Título: ${media.title}`,
    media.author && `Autor: ${media.author}`,
    `Link: ${media.url}`,
    media.duration && `Duração: ${formatTimecode(media.duration)}`,
    section && `Trecho: ${describeSection(section)}`,
    `Qualidade: ${mode === 'edit' ? 'Pronto pra edição (H.264 + AAC)' : 'Original'}`,
    `Baixado com o Hub do Editor em ${new Date().toLocaleString('pt-BR')}`,
    media.description && `\nDescrição:\n${media.description}`,
  ].filter(Boolean).join('\n');
}
