import { formatTimecode } from './format.js';
import { toast } from './toast.js';

const STEPS = 1000; // scrubber resolution

/**
 * The Suno preview player, inline in the result: a play button, a thin
 * scrubber and the times. `root` gets `data-playing`. The Mac's media keys
 * and Now Playing widget control it too.
 */
export function createMiniPlayer({ player: audio, playToggle, scrubber, elapsed, total }, root) {
  let track = null;
  let seeking = false;
  let frame = 0;

  const duration = () => (Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : track?.duration ?? 0);

  function render() {
    const length = duration();
    if (!seeking) scrubber.value = String(length ? Math.round((audio.currentTime / length) * STEPS) : 0);
    const ratio = Number(scrubber.value) / STEPS;
    scrubber.style.setProperty('--progress', `${ratio * 100}%`);
    elapsed.textContent = formatTimecode(seeking ? ratio * length : audio.currentTime);
    total.textContent = formatTimecode(length);
  }

  // timeupdate fires ~4×/s; while playing, follow the frame rate instead.
  function tick() {
    render();
    frame = requestAnimationFrame(tick);
  }

  function sync() {
    const playing = Boolean(track) && !audio.paused && !audio.ended;
    root.dataset.playing = String(playing);
    playToggle.setAttribute('aria-label', playing ? 'Pausar' : 'Ouvir');
    cancelAnimationFrame(frame);
    if (playing) frame = requestAnimationFrame(tick);
    if ('mediaSession' in navigator) navigator.mediaSession.playbackState = playing ? 'playing' : 'paused';
    render();
  }

  playToggle.addEventListener('click', () => {
    if (!track) return;
    if (!audio.paused) {
      audio.pause();
      return;
    }
    audio.play().catch((error) => {
      if (error.name !== 'AbortError') toast('Não foi possível tocar esta música.', { tone: 'error' });
    });
  });
  scrubber.addEventListener('input', () => {
    seeking = true;
    render();
  });
  scrubber.addEventListener('change', () => {
    const length = duration();
    if (length) audio.currentTime = (Number(scrubber.value) / STEPS) * length;
    seeking = false;
    render();
  });
  for (const type of ['play', 'pause', 'ended', 'emptied']) audio.addEventListener(type, sync);
  for (const type of ['loadedmetadata', 'durationchange', 'seeked']) audio.addEventListener(type, render);

  if ('mediaSession' in navigator) {
    const handlers = {
      play: () => track && audio.play(),
      pause: () => audio.pause(),
      seekbackward: () => { audio.currentTime = Math.max(0, audio.currentTime - 10); },
      seekforward: () => { audio.currentTime = Math.min(duration(), audio.currentTime + 10); },
    };
    for (const [action, handler] of Object.entries(handlers)) {
      try {
        navigator.mediaSession.setActionHandler(action, handler);
      } catch {
        // Not supported here; the on-page controls still work.
      }
    }
  }

  sync();

  return {
    /** `{ src, title, artist, artwork, duration }` — ready to play, paused. */
    load(next) {
      track = next;
      audio.pause();
      audio.src = next.src;
      if ('mediaSession' in navigator && 'MediaMetadata' in window) {
        navigator.mediaSession.metadata = new MediaMetadata({
          title: next.title,
          artist: next.artist ?? '',
          album: 'Hub do Editor',
          artwork: next.artwork ? [{ src: next.artwork }] : [],
        });
      }
      sync();
    },
    pause: () => audio.pause(),
  };
}
