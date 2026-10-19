import { api } from './api.js';
import { refs } from './dom.js';
import { bindDownloadButtons } from './downloadButtons.js';
import { formatCount, formatTimecode } from './format.js';
import { renderLyrics } from './lyrics.js';
import { createMiniPlayer } from './miniPlayer.js';
import { showCover, withSkeleton } from './preview.js';
import { RecentList } from './recentList.js';
import { toast, toastError } from './toast.js';
import { bindUrlForm } from './urlForm.js';

/** The Suno page: listen first, read the lyrics, and every audio format. */
export function createSunoPane(root, { analyze, queue }) {
  const ui = refs(root);
  let song = null;

  const form = bindUrlForm(ui, (url) => withSkeleton(ui, () => analyze(url)));
  const recent = new RecentList(ui.history, { platform: 'suno', onOpen: (url) => form.analyze(url) });
  const player = createMiniPlayer(ui, ui.listen);
  const downloads = bindDownloadButtons(ui.preview, {
    queue,
    request: (format) => song && { url: song.url, format },
    artwork: () => song?.thumbnail,
  });

  ui.toggleLyrics.addEventListener('click', () => toggle(ui.lyricsPanel, ui.toggleLyrics));
  ui.toggleVideo.addEventListener('click', () => {
    if (toggle(ui.videoPanel, ui.toggleVideo)) {
      player.pause();
      ui.video.play();
    } else {
      ui.video.pause();
    }
  });

  ui.copyLyrics.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(song.lyrics);
      toast('Letra copiada.', { tone: 'success' });
    } catch (error) {
      toastError(error);
    }
  });

  function show(media) {
    song = media;
    ui.input.value = media.url;
    showCover(ui, media.thumbnail);
    ui.title.textContent = media.title;
    ui.author.textContent = media.authorHandle ? `${media.author} · @${media.authorHandle}` : media.author;
    ui.kicker.textContent = ['Música', media.modelVersion && `Suno ${media.modelVersion.toUpperCase()}`]
      .filter(Boolean).join(' · ');
    ui.meta.textContent = [
      media.duration && formatTimecode(media.duration),
      media.isInstrumental ? 'Instrumental' : 'Com letra',
      media.plays != null && `${formatCount(media.plays)} plays`,
      ...media.tags.slice(0, 3).map((tag) => `#${tag}`),
    ].filter(Boolean).join(' · ');

    player.load({
      src: api.sunoStreamUrl(media.id),
      title: media.title,
      artist: media.author,
      artwork: media.thumbnail,
      duration: media.duration,
    });

    renderLyrics(ui.lyrics, media.lyrics);
    ui.toggleLyrics.hidden = ui.lyricsCard.hidden = !media.lyrics;
    ui.toggleVideo.hidden = ui.videoCard.hidden = !media.videoUrl;
    toggle(ui.lyricsPanel, ui.toggleLyrics, false);
    toggle(ui.videoPanel, ui.toggleVideo, false);
    ui.video.pause();
    if (media.videoUrl) ui.video.src = media.videoUrl;
    else ui.video.removeAttribute('src');

    downloads.reset();
    ui.skeleton.hidden = true;
    ui.preview.hidden = false;
    recent.add({ url: media.url, title: media.title, subtitle: media.author, thumbnail: media.thumbnail });
  }

  return {
    show,
    analyze: form.analyze,
    preview: ui.preview,
    hasResult: () => !ui.preview.hidden || !ui.skeleton.hidden,
    deactivate() {
      player.pause();
      ui.video.pause();
    },
  };
}

/** Opens/closes an expandable section; returns whether it is now open. */
function toggle(panel, button, open = panel.hidden) {
  panel.hidden = !open;
  button.setAttribute('aria-expanded', String(open));
  return open;
}
