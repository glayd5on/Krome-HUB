import { api } from './api.js';
import { cloneTemplate, refs, saveFile, setImage } from './dom.js';
import { describeSection, formatBytes, formatTimecode } from './format.js';
import { toast, toastError } from './toast.js';

const PROVIDER_LABELS = { suno: 'Suno', youtube: 'YouTube', instagram: 'Instagram', tiktok: 'TikTok', pinterest: 'Pinterest' };
const FORMAT_LABELS = {
  video: 'Vídeo MP4', audio: 'MP3', wav: 'WAV', m4a: 'M4A', thumb: 'Imagem JPG', lyrics: 'Letra', zip: 'Pacote ZIP',
};
const STAGE_LABELS = {
  starting: 'Iniciando',
  resolving: 'Analisando o link',
  downloading: 'Baixando',
  trimming: 'Baixando e recortando o trecho',
  decrypting: 'Descriptografando o áudio',
  transcoding: 'Convertendo para H.264',
  encoding: 'Convertendo o áudio',
  packaging: 'Montando o ZIP',
};
const ACTIVE_STATUSES = new Set(['queued', 'running']);
const DONE_FLASH_MS = 2500;

/**
 * The download queue. The server owns the queue; this view mirrors it over
 * Server-Sent Events, so progress survives a page reload. Downloads started
 * from this page are saved automatically when they finish.
 *
 * Besides the list in the panel, it drives every `[data-downloads-indicator]`
 * (a ring of overall progress) and `[data-downloads-count]` on the page, and
 * lets buttons follow their own job with `watch()`.
 */
export function createDownloadQueue(root) {
  const ui = refs(root);
  const rows = new Map(); // job id → { node, ui, job }
  const startedHere = new Map(); // ids to save (or report) when they finish
  const watchers = new Map(); // job id → Set of callbacks
  let doneFlashUntil = 0;

  const player = document.getElementById('video-player');
  const video = player.querySelector('video');
  player.addEventListener('close', () => {
    video.removeAttribute('src');
    video.load();
  });

  function openPlayer(job) {
    player.querySelector('h2').textContent = job.title;
    player.querySelector('a').href = api.jobFileUrl(job.id);
    video.src = `/api/jobs/${encodeURIComponent(job.id)}/player`;
    if (!player.open) player.showModal();
    video.play().catch(() => {}); // Browsers can require a click on Play.
  }

  listen();
  ui.batchForm.addEventListener('submit', addBatch);
  ui.clearFinished.addEventListener('click', () => {
    for (const { job } of rows.values()) {
      if (!ACTIVE_STATUSES.has(job.status)) remove(job.id);
    }
  });
  renderSummary();

  function listen() {
    // EventSource reconnects by itself; each connection starts with a full snapshot.
    const events = new EventSource(api.jobEventsUrl);
    events.addEventListener('snapshot', (event) => {
      const jobs = JSON.parse(event.data);
      const ids = new Set(jobs.map((job) => job.id));
      for (const id of rows.keys()) if (!ids.has(id)) removeRow(id);
      jobs.forEach(upsert);
    });
    events.addEventListener('job', (event) => upsert(JSON.parse(event.data)));
    events.addEventListener('removed', (event) => removeRow(JSON.parse(event.data).id));
  }

  /** Queues a download. Throws when the server rejects it (unknown link, bad trim…). */
  async function add(request, delivery = 'save') {
    const job = await api.createJob(request);
    startedHere.set(job.id, delivery);
    upsert(job);
    return job;
  }

  /** Queues a download from a button; problems become a toast. Resolves to the job, or null. */
  async function enqueue(request, delivery) {
    try {
      const job = await add(request, delivery);
      toast(`${FORMAT_LABELS[request.format] ?? 'Download'} adicionado aos downloads.`, { tone: 'success' });
      return job;
    } catch (error) {
      toastError(error);
      return null;
    }
  }

  /** Calls `callback(job)` on every update of one job (`null` once it's gone). Returns an unsubscribe function. */
  function watch(id, callback) {
    if (!watchers.has(id)) watchers.set(id, new Set());
    watchers.get(id).add(callback);
    const job = rows.get(id)?.job;
    if (job) callback(job);
    return () => watchers.get(id)?.delete(callback);
  }

  async function addBatch(event) {
    event.preventDefault();
    const form = ui.batchForm;
    const { links, format, mode } = Object.fromEntries(new FormData(form));
    const urls = [...new Set(links.split(/\s+/).filter(Boolean))];
    if (!urls.length) {
      toast('Cole pelo menos um link.', { tone: 'error' });
      return;
    }

    const results = await Promise.allSettled(urls.map((url) => add({ url, format, mode })));
    const rejected = urls.filter((_, index) => results[index].status === 'rejected');
    const added = urls.length - rejected.length;

    // Links that didn't make it stay in the box so they can be fixed.
    form.elements.links.value = rejected.join('\n');
    if (!rejected.length) {
      toast(`${added} ${added === 1 ? 'link adicionado' : 'links adicionados'} aos downloads.`, { tone: 'success' });
    } else {
      const reason = results.find((result) => result.status === 'rejected').reason.message;
      const leftOver = rejected.length === 1 ? '1 ficou' : `${rejected.length} ficaram`;
      toast(`${added} na fila · ${leftOver} na caixa: ${reason}`, { tone: 'error' });
    }
  }

  async function remove(id) {
    try {
      await api.removeJob(id);
    } catch (error) {
      if (error.status !== 404) {
        toastError(error);
        return;
      }
    }
    removeRow(id);
  }

  function upsert(job) {
    const row = rows.get(job.id) ?? createRow(job.id);
    // Snapshots can arrive out of order (POST response vs. live events).
    if (!row.job || job.revision >= row.job.revision) {
      row.job = job;
      renderRow(row);
      renderSummary();
      for (const callback of watchers.get(job.id) ?? []) callback(job);
    }
    notifyIfFinished(row.job);
  }

  function notifyIfFinished(job) {
    if (!startedHere.has(job.id) || ACTIVE_STATUSES.has(job.status)) return;
    const delivery = startedHere.get(job.id);
    startedHere.delete(job.id);

    if (job.status === 'done') {
      if (delivery === 'player') openPlayer(job);
      else saveFile(api.jobFileUrl(job.id));
      toast(`Pronto: ${job.fileName}`, { tone: 'success' });
      doneFlashUntil = Date.now() + DONE_FLASH_MS;
      setTimeout(renderIndicators, DONE_FLASH_MS + 50);
      renderIndicators();
    } else if (job.status === 'failed') {
      toast(`Falhou: ${job.error}`, { tone: 'error' });
    }
  }

  function createRow(id) {
    const node = cloneTemplate('job-template').firstElementChild;
    const row = { node, ui: refs(node), job: null };
    row.ui.play.addEventListener('click', () => openPlayer(row.job));
    row.ui.remove.addEventListener('click', () => remove(id));
    ui.list.prepend(node);
    rows.set(id, row);
    return row;
  }

  function removeRow(id) {
    rows.get(id)?.node.remove();
    rows.delete(id);
    startedHere.delete(id);
    for (const callback of watchers.get(id) ?? []) callback(null);
    watchers.delete(id);
    renderSummary();
  }

  function renderRow({ node, ui: row, job }) {
    const active = ACTIVE_STATUSES.has(job.status);
    const percent = progressPercent(job);
    const actionLabel = active ? 'Cancelar download' : 'Remover da lista';

    node.dataset.status = job.status;
    node.dataset.platform = job.request.provider;
    row.title.textContent = job.title;
    row.title.title = job.title;
    row.meta.textContent = describeRequest(job.request);
    setImage(row.thumb, job.thumbnail);

    row.progress.classList.toggle('is-indeterminate', job.status === 'running' && percent === null);
    row.bar.style.width = `${active ? percent ?? 0 : 100}%`;
    if (percent === null) row.progress.removeAttribute('aria-valuenow');
    else row.progress.setAttribute('aria-valuenow', String(percent));

    row.status.textContent = describeStatus(job, percent);
    row.play.hidden = job.status !== 'done' || job.request.format !== 'video' || !job.fileName?.toLowerCase().endsWith('.mp4');
    row.save.hidden = job.status !== 'done';
    row.save.href = api.jobFileUrl(job.id);
    row.remove.title = actionLabel;
    row.remove.setAttribute('aria-label', actionLabel);
  }

  function renderSummary() {
    const count = (predicate) => [...rows.values()].filter(({ job }) => job && predicate(job.status)).length;
    const running = count((status) => status === 'running');
    const queued = count((status) => status === 'queued');
    const done = count((status) => status === 'done');
    const failed = count((status) => status === 'failed' || status === 'canceled');

    ui.summary.textContent = [
      running && `${running} baixando`,
      queued && `${queued} na fila`,
      done && `${done} ${done === 1 ? 'pronto' : 'prontos'}`,
      failed && `${failed} com problema`,
    ].filter(Boolean).join(' · ');
    ui.empty.hidden = rows.size > 0;
    ui.clearFinished.hidden = done + failed === 0;
    renderIndicators();
  }

  /** The ring around every Downloads button, and the count badges. */
  function renderIndicators() {
    const active = [...rows.values()].map(({ job }) => job).filter((job) => job && ACTIVE_STATUSES.has(job.status));
    const known = active.map(progressPercent).filter((percent) => percent !== null);
    const percent = known.length ? known.reduce((sum, value) => sum + value, 0) / active.length : null;
    const state = active.length ? 'active' : Date.now() < doneFlashUntil ? 'done' : 'idle';

    for (const indicator of document.querySelectorAll('[data-downloads-indicator]')) {
      indicator.dataset.state = state;
      indicator.dataset.indeterminate = String(state === 'active' && percent === null);
      indicator.style.setProperty('--p', String(Math.round(percent ?? 0)));
    }
    for (const badge of document.querySelectorAll('[data-downloads-count]')) {
      badge.textContent = String(active.length);
      badge.hidden = active.length === 0;
    }
  }

  return { enqueue, watch };
}

function progressPercent(job) {
  return job.progress == null ? null : Math.round(job.progress * 100);
}

function describeRequest({ provider, format, mode, section }) {
  const isVideo = format === 'video' || format === 'zip';
  return [
    PROVIDER_LABELS[provider],
    FORMAT_LABELS[format] ?? format,
    isVideo && mode === 'edit' && 'Pronto pra edição',
    section && `✂ ${describeSection(section)}`,
  ].filter(Boolean).join(' · ');
}

function describeStatus(job, percent) {
  switch (job.status) {
    case 'queued':
      return 'Na fila, começa assim que houver vaga.';
    case 'running':
      return [
        STAGE_LABELS[job.stage] ?? job.stage,
        percent !== null && `${percent}%`,
        job.speed && `${formatBytes(job.speed)}/s`,
        job.eta > 0 && `faltam ${formatTimecode(job.eta)}`,
      ].filter(Boolean).join(' · ');
    case 'done':
      return `Pronto · ${formatBytes(job.size)}`;
    case 'failed':
      return job.error;
    default:
      return 'Cancelado.';
  }
}
