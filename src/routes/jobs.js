import { Router } from 'express';
import { badRequest, notFound } from '../http/errors.js';
import { parseSection } from '../../shared/format.js';

const MODES = new Set(['original', 'edit']);
const SSE_HEARTBEAT_MS = 25_000;

/**
 * Download queue: create jobs, follow their progress live, fetch or remove results.
 * On a server, `req.visitorId` limits everything to the jobs of this browser.
 */
export function jobsRouter({ jobs, providers }) {
  const router = Router();

  router.get('/', (req, res) => {
    res.json(jobs.list(req.visitorId));
  });

  /** Server-Sent Events: a snapshot first, then every change as it happens. */
  router.get('/events', (req, res) => {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      Connection: 'keep-alive',
    });
    const send = (event, data) => res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    const mine = (owner) => req.visitorId === undefined || owner === req.visitorId;
    const onUpdate = (job, owner) => mine(owner) && send('job', job);
    const onRemoved = (removal, owner) => mine(owner) && send('removed', removal);
    const heartbeat = setInterval(() => res.write(': ping\n\n'), SSE_HEARTBEAT_MS);

    send('snapshot', jobs.list(req.visitorId));
    jobs.on('update', onUpdate);
    jobs.on('removed', onRemoved);

    req.on('close', () => {
      clearInterval(heartbeat);
      jobs.off('update', onUpdate);
      jobs.off('removed', onRemoved);
    });
  });

  router.post('/', (req, res) => {
    const { provider, url } = providers.match(req.body?.url);
    const options = parseDownloadOptions(provider, req.body);
    const job = jobs.add({
      owner: req.visitorId,
      request: { provider: provider.id, url, ...options },
      run: (task) => provider.download(url, options, task),
    });
    res.status(202).json(job);
  });

  router.get('/:id/file', (req, res) => {
    const result = jobs.resultOf(req.params.id, req.visitorId);
    if (!result) throw notFound('Arquivo indisponível: o download ainda não terminou ou já expirou.');
    res.download(result.filePath, result.fileName);
  });

  router.get('/:id/player', (req, res) => {
    const result = jobs.resultOf(req.params.id, req.visitorId);
    if (!result || !result.fileName.toLowerCase().endsWith('.mp4')) {
      throw notFound('Este vídeo ainda não está disponível para reprodução.');
    }
    res.attachment(result.fileName);
    res.set('Content-Disposition', res.get('Content-Disposition').replace(/^attachment/, 'inline'));
    res.set('Cache-Control', 'private, no-store');
    res.type('video/mp4').sendFile(result.filePath);
  });

  router.delete('/:id', (req, res) => {
    if (!jobs.remove(req.params.id, req.visitorId)) throw notFound('Download não encontrado.');
    res.status(204).end();
  });

  return router;
}

/** @returns {import('../providers/index.js').DownloadOptions} */
function parseDownloadOptions(provider, { format, mode = 'original', start, end } = {}) {
  if (!provider.formats.includes(format)) {
    throw badRequest(`Formato "${format}" indisponível para ${provider.label}.`);
  }
  if (!MODES.has(mode)) {
    throw badRequest(`Modo de qualidade "${mode}" inválido.`);
  }

  let section;
  try {
    section = parseSection({ start, end });
  } catch (error) {
    throw badRequest(error.message);
  }
  if (section && !provider.supportsSections) {
    throw badRequest(`${provider.label} não permite baixar só um trecho.`);
  }

  return { format, mode, section: format === 'thumb' ? null : section };
}
