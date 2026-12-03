import { cloneTemplate, el, refs, safeHttpUrl } from './dom.js';
import { bindDownloadButtons } from './downloadButtons.js';
import { describeSection, formatCount, formatTimecode, parseSection, resolutionLabel } from './format.js';
import { mountInstagramSession } from './instagramSession.js';
import { showCover, withSkeleton } from './preview.js';
import { RecentList } from './recentList.js';
import { bindUrlForm } from './urlForm.js';

/**
 * A media page built from #media-pane-template:
 * the link field, then — like an Apple Store product page — the result,
 * the quality choice, an optional trim and the formats.
 */
export function createMediaPane(root, platform, { analyze, queue }) {
  root.append(cloneTemplate('media-pane-template'));
  const ui = refs(root);
  const videoActions = ui.downloads.querySelectorAll('[data-format="video"], [data-format="audio"], .formats-cta');
  let media = null;

  fillStaticCopy(ui, platform);
  const session = platform.hasSession ? mountInstagramSession(ui.session) : null;
  const form = bindUrlForm(ui, (url) => withSkeleton(ui, () => analyze(url)));
  const recent = new RecentList(ui.history, { platform: platform.id, onOpen: (url) => form.analyze(url) });
  const downloads = bindDownloadButtons(ui.preview, {
    queue,
    artwork: () => media?.thumbnail,
    request(format) {
      if (!media) return null;
      if (format === 'thumb') return { url: media.url, format };
      // The server validates the trim again and explains any problem.
      const { mode, start, end } = Object.fromEntries(new FormData(ui.options));
      return { url: media.url, format, mode, start, end };
    },
  });

  ui.options.addEventListener('submit', (event) => event.preventDefault()); // Enter in a field
  ui.options.addEventListener('input', updateTrimHint);
  ui.trimClear.addEventListener('click', () => {
    ui.options.elements.start.value = '';
    ui.options.elements.end.value = '';
    updateTrimHint();
  });

  /** Live feedback for the trim fields. */
  function updateTrimHint() {
    const { start, end } = ui.options.elements;
    ui.trimClear.hidden = !start.value && !end.value;

    let message = 'Deixe em branco para baixar inteiro. Aceita segundos, m:ss ou h:mm:ss.';
    let invalid = false;
    try {
      const section = parseSection({ start: start.value, end: end.value });
      if (section && media?.duration && section.start >= media.duration) {
        throw new RangeError(`O vídeo tem só ${formatTimecode(media.duration)}.`);
      }
      if (section) {
        const length = (section.end ?? media?.duration ?? NaN) - section.start;
        message = `Vai baixar ${describeSection(section)}${Number.isFinite(length) ? ` (${formatTimecode(length)})` : ''}. `
          + 'O corte é preciso e sai em H.264.';
      }
    } catch (error) {
      message = error.message;
      invalid = true;
    }

    ui.trimHint.textContent = message;
    ui.trimHint.dataset.state = invalid ? 'error' : '';
    start.setAttribute('aria-invalid', String(invalid));
    end.setAttribute('aria-invalid', String(invalid));
  }

  function show(item) {
    if (item.url !== media?.url) {
      ui.options.elements.start.value = '';
      ui.options.elements.end.value = '';
    }
    media = item;

    const resolution = resolutionLabel(item.width, item.height);
    const authorLink = safeHttpUrl(item.authorUrl);
    const imageOnly = Boolean(item.imageOnly);

    ui.input.value = item.url;
    ui.options.hidden = imageOnly;
    for (const action of videoActions) action.hidden = imageOnly;
    ui.playerButton.hidden = imageOnly || platform.id !== 'youtube';
    ui.coverName.textContent = imageOnly ? 'Imagem' : 'Capa';
    ui.coverDescription.textContent = imageOnly ? 'A imagem disponível do Pin.' : 'A thumbnail na maior resolução.';
    ui.cover.alt = imageOnly ? item.title : 'Capa';
    showCover(ui, item.thumbnail);
    ui.resolution.textContent = resolution ?? '';
    ui.videoTag.textContent = resolution ? `Até ${resolution}` : 'MP4';
    ui.title.textContent = item.title;
    ui.author.textContent = item.author ?? '—';
    if (authorLink) ui.author.href = authorLink;
    else ui.author.removeAttribute('href');

    ui.kicker.textContent = [
      imageOnly ? 'Pin de imagem' : platform.kind,
      resolution && `${resolution}${item.fps ? ` · ${Math.round(item.fps)} fps` : ''}`,
    ].filter(Boolean).join(' · ');
    ui.meta.textContent = [
      item.duration && formatTimecode(item.duration),
      item.views != null && `${formatCount(item.views)} visualizações`,
      item.likes != null && `${formatCount(item.likes)} curtidas`,
    ].filter(Boolean).join(' · ');

    updateTrimHint();
    downloads.reset();
    ui.skeleton.hidden = true;
    ui.preview.hidden = false;
    recent.add({
      url: item.url,
      title: item.title,
      subtitle: [item.author, resolution].filter(Boolean).join(' · '),
      thumbnail: item.thumbnail,
    });
  }

  return {
    show,
    analyze: form.analyze,
    preview: ui.preview,
    hasResult: () => !ui.preview.hidden || !ui.skeleton.hidden,
    openSession: () => session?.open(),
  };
}

function fillStaticCopy(ui, platform) {
  const inputId = `${platform.id}-url`;

  ui.heading.textContent = platform.title;
  ui.subtitle.textContent = platform.subtitle;
  ui.input.id = inputId;
  ui.input.placeholder = platform.placeholder;
  ui.label.htmlFor = inputId;
  ui.label.textContent = platform.inputLabel;
  ui.card.dataset.orientation = platform.orientation;

  ui.examplesTitle.hidden = platform.examples.length === 0;
  ui.examplesTitle.after(...platform.examples.map(({ label, url }) =>
    el('button', { type: 'button', class: 'chip', 'data-example-url': url }, label)));
}
