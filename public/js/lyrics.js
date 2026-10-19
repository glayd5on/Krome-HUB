import { el } from './dom.js';

/**
 * Lyrics as Apple Music sets them: big bold lines, with section markers
 * such as "[Verse 1]" turned into small captions.
 */
export function renderLyrics(container, text) {
  container.replaceChildren(...String(text ?? '').trim().split('\n').map((line) => {
    const content = line.trim();
    if (!content) return el('div', { class: 'lyric-gap' });
    const section = /^\[(.+)\]$/.exec(content);
    if (section) return el('p', { class: 'lyric-section' }, section[1]);
    return el('p', { class: 'lyric-line' }, content);
  }));
}
