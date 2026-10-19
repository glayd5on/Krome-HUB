import { runProcess } from '../lib/process.js';

/** H.264 + AAC settings used whenever video has to be re-encoded for editing. */
export const EDITABLE_VIDEO_ARGS = ['-c:v', 'libx264', '-preset', 'fast', '-crf', '18', '-pix_fmt', 'yuv420p'];
export const EDITABLE_AUDIO_ARGS = ['-c:a', 'aac', '-b:a', '192k'];

/** Reads duration, codecs and resolution. Embedded cover art is not counted as video. */
export async function probeMedia(filePath, { signal } = {}) {
  const { stdout } = await runProcess('ffprobe', [
    '-v', 'error',
    '-show_entries', 'format=duration:stream=codec_type,codec_name,width,height:stream_disposition=attached_pic',
    '-of', 'json',
    filePath,
  ], { signal });

  const { format = {}, streams = [] } = JSON.parse(stdout);
  const video = streams.find((stream) => stream.codec_type === 'video' && !stream.disposition?.attached_pic);
  const audio = streams.find((stream) => stream.codec_type === 'audio');

  return {
    duration: Number(format.duration) || 0,
    video: video ? { codec: video.codec_name, width: video.width, height: video.height } : null,
    audio: audio ? { codec: audio.codec_name } : null,
  };
}

/**
 * Runs ffmpeg. With `duration` and `onProgress`, progress is reported as a
 * 0–1 fraction parsed from ffmpeg's machine-readable `-progress` output.
 */
export function runFfmpeg(args, { signal, duration, onProgress } = {}) {
  const tracksProgress = Boolean(onProgress && duration);

  return runProcess('ffmpeg', [
    '-hide_banner', '-nostdin', '-y', '-loglevel', 'error',
    ...(tracksProgress ? ['-progress', 'pipe:1', '-nostats'] : []),
    ...args,
  ], {
    signal,
    onStdoutLine: tracksProgress
      ? (line) => {
          const match = /^out_time_us=(\d+)$/.exec(line);
          if (match) onProgress(Math.min(1, Number(match[1]) / 1e6 / duration));
        }
      : undefined,
  });
}

/**
 * Encodes the first audio track as a 320 kbps MP3 without tags (see id3.js).
 * With a `section`, only that window is kept — decoding makes the cut exact.
 */
export function encodeMp3(input, output, { section, ...options } = {}) {
  return runFfmpeg([
    ...(section ? ['-ss', String(section.start)] : []),
    ...(section?.end != null ? ['-t', String(section.end - section.start)] : []),
    '-i', input,
    '-map', '0:a:0', '-map_metadata', '-1',
    '-c:a', 'libmp3lame', '-b:a', '320k',
    '-id3v2_version', '0',
    '-f', 'mp3',
    output,
  ], options);
}

/** Uncompressed PCM 16-bit / 44.1 kHz. */
export function encodeWav(input, output, options) {
  return runFfmpeg([
    '-i', input,
    '-map', '0:a:0', '-map_metadata', '-1',
    '-c:a', 'pcm_s16le', '-ar', '44100',
    output,
  ], options);
}

export function convertImageToJpeg(input, output, options) {
  return runFfmpeg(['-i', input, '-frames:v', '1', '-q:v', '2', output], options);
}

/** Whether Premiere/DaVinci will import the file as-is (H.264 video, AAC audio). */
export function isEditable({ video, audio }) {
  return (!video || video.codec === 'h264') && (!audio || audio.codec === 'aac');
}

/**
 * Converts to H.264 + AAC in MP4. Streams that are already compatible are
 * copied, so a VP9 video with AAC audio only has its video re-encoded.
 */
export function convertToEditable(input, output, probe, { signal, onProgress } = {}) {
  const copyVideo = !probe.video || probe.video.codec === 'h264';
  const copyAudio = !probe.audio || probe.audio.codec === 'aac';

  return runFfmpeg([
    '-i', input,
    '-map', '0:v:0?', '-map', '0:a:0?',
    ...(copyVideo ? ['-c:v', 'copy'] : EDITABLE_VIDEO_ARGS),
    ...(copyAudio ? ['-c:a', 'copy'] : EDITABLE_AUDIO_ARGS),
    '-movflags', '+faststart',
    output,
  ], { signal, duration: probe.duration, onProgress });
}
