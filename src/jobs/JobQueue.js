import { randomUUID } from 'node:crypto';
import { EventEmitter } from 'node:events';
import { mkdir, rm, stat } from 'node:fs/promises';
import path from 'node:path';

const PROGRESS_THROTTLE_MS = 250;

/**
 * What a provider receives while producing a download.
 *
 * @typedef {object} Task
 * @property {AbortSignal} signal       aborted when the user cancels
 * @property {string} workDir           private scratch directory for this job
 * @property {(name: string) => string} file                   path inside workDir
 * @property {(stage: string) => void} setStage                 e.g. 'downloading', 'transcoding'
 * @property {(fraction: number | null, transfer?: { speed?: number | null, eta?: number | null }) => void} setProgress
 * @property {(media: { title?: string, author?: string, thumbnail?: string }) => void} describe
 * @property {<T>(key: string, create: () => Promise<T>) => Promise<T>} once  memoises a step within the job
 */

/**
 * In-memory download queue. Jobs run with bounded concurrency, each in its
 * own work directory, and report progress through `update` events. Finished
 * files stay on disk until the job is removed or expires.
 *
 * On a server each job belongs to the browser that started it (`owner`), so
 * people sharing the HUB only see their own downloads. Methods taking an
 * `owner` ignore other people's jobs; without one (on this computer) they
 * see every job.
 *
 * Events: `update` (public job snapshot, owner), `removed` ({ id }, owner).
 */
export class JobQueue extends EventEmitter {
  #jobs = new Map();
  #waiting = [];
  #running = 0;
  #workRoot;
  #concurrency;
  #retentionMs;

  /** Creates a queue with an empty work directory (leftovers from a crash are wiped). */
  static async create({ workRoot, concurrency = 2, retentionMs = 60 * 60 * 1000 }) {
    await removeDirectory(workRoot);
    await mkdir(workRoot, { recursive: true });
    return new JobQueue({ workRoot, concurrency, retentionMs });
  }

  constructor({ workRoot, concurrency, retentionMs }) {
    super();
    this.#workRoot = workRoot;
    this.#concurrency = concurrency;
    this.#retentionMs = retentionMs;
  }

  /**
   * @param {object} spec
   * @param {string} [spec.owner]   the browser that asked for it (server only)
   * @param {object} spec.request   what was asked for; echoed to the page
   * @param {(task: Task) => Promise<import('../providers/index.js').DownloadResult>} spec.run
   */
  add({ owner, request, run }) {
    const id = randomUUID();
    const job = new Job({ id, owner, request, run, workDir: path.join(this.#workRoot, id) });

    this.#jobs.set(id, job);
    this.#waiting.push(job);
    this.#publish(job);
    this.#drain();
    return job.toJSON();
  }

  list(owner) {
    return [...this.#jobs.values()].filter((job) => job.belongsTo(owner)).map((job) => job.toJSON());
  }

  /** The finished file of a job, or null while it is still running. */
  resultOf(id, owner) {
    const job = this.#jobs.get(id);
    return job?.belongsTo(owner) ? job.result : null;
  }

  /** Cancels the job if it is active, deletes its files and forgets it. */
  remove(id, owner) {
    const job = this.#jobs.get(id);
    if (!job?.belongsTo(owner)) return false;

    this.#jobs.delete(id);
    this.#waiting = this.#waiting.filter((waiting) => waiting !== job);
    clearTimeout(job.expiryTimer);
    clearTimeout(job.publishTimer);

    // A running job cleans up its own directory once its processes have exited.
    if (job.status === 'running') job.controller.abort();
    else void removeDirectory(job.workDir);

    this.emit('removed', { id }, job.owner);
    return true;
  }

  /** Stops everything and deletes all files — used on shutdown. */
  async dispose() {
    for (const id of [...this.#jobs.keys()]) this.remove(id);
    await removeDirectory(this.#workRoot);
  }

  #drain() {
    while (this.#running < this.#concurrency && this.#waiting.length) {
      void this.#run(this.#waiting.shift());
    }
  }

  async #run(job) {
    this.#running += 1;
    Object.assign(job, { status: 'running', stage: 'starting' });
    this.#publish(job);

    try {
      await mkdir(job.workDir, { recursive: true });
      const result = await job.run(this.#createTask(job));
      const { size } = await stat(result.filePath);
      Object.assign(job, { status: 'done', stage: 'done', progress: 1, speed: null, eta: null });
      job.result = { ...result, size };
    } catch (error) {
      if (job.controller.signal.aborted) {
        job.status = 'canceled';
      } else {
        console.error(`[job ${job.id}]`, error);
        Object.assign(job, { status: 'failed', error: error.message || 'Erro inesperado.' });
      }
      await removeDirectory(job.workDir);
    } finally {
      this.#running -= 1;
      this.#settle(job);
      this.#drain();
    }
  }

  /** Finished jobs linger so the page can show them and re-download, then expire. */
  #settle(job) {
    if (!this.#jobs.has(job.id)) {
      void removeDirectory(job.workDir); // removed while it was running
      return;
    }
    job.expiryTimer = setTimeout(() => this.remove(job.id), this.#retentionMs).unref();
    this.#publish(job);
  }

  /** @returns {Task} */
  #createTask(job) {
    const memo = new Map();
    const changed = () => this.#publish(job);
    const progressed = () => this.#publishThrottled(job);

    return {
      signal: job.controller.signal,
      workDir: job.workDir,
      file: (name) => path.join(job.workDir, name),
      setStage: (stage) => {
        Object.assign(job, { stage, progress: null, speed: null, eta: null });
        changed();
      },
      setProgress: (fraction, { speed = null, eta = null } = {}) => {
        Object.assign(job, { progress: fraction, speed, eta });
        progressed();
      },
      describe: ({ title, author, thumbnail }) => {
        Object.assign(job, {
          title: title ?? job.title,
          author: author ?? job.author,
          thumbnail: thumbnail ?? job.thumbnail,
        });
        changed();
      },
      once: (key, create) => {
        if (!memo.has(key)) memo.set(key, create());
        return memo.get(key);
      },
    };
  }

  #publish(job) {
    clearTimeout(job.publishTimer);
    job.publishTimer = null;
    job.publishedAt = Date.now();
    job.revision += 1; // lets the page ignore snapshots that arrive out of order
    if (this.#jobs.has(job.id)) this.emit('update', job.toJSON(), job.owner);
  }

  /** Progress ticks many times per second; the page only needs a few updates. */
  #publishThrottled(job) {
    if (job.publishTimer) return;
    const wait = Math.max(0, job.publishedAt + PROGRESS_THROTTLE_MS - Date.now());
    job.publishTimer = setTimeout(() => this.#publish(job), wait);
  }
}

/** Retries cover Windows briefly holding files of a process that was just killed. */
function removeDirectory(directory) {
  return rm(directory, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
    .catch((error) => console.warn(`[jobs] não foi possível apagar ${directory}: ${error.message}`));
}

class Job {
  status = 'queued'; // queued → running → done | failed | canceled
  stage = 'queued';
  progress = null; // 0–1, or null while indeterminate
  speed = null; // bytes per second while transferring
  eta = null; // seconds
  author = null;
  thumbnail = null;
  error = null;
  result = null;
  revision = 0;
  controller = new AbortController();
  createdAt = Date.now();
  publishedAt = 0;
  publishTimer = null;
  expiryTimer = null;

  constructor({ id, owner, request, run, workDir }) {
    this.id = id;
    this.owner = owner;
    this.request = request;
    this.run = run;
    this.workDir = workDir;
    this.title = request.url;
  }

  /** Without an owner to check (on this computer), every job is visible. */
  belongsTo(owner) {
    return owner === undefined || this.owner === owner;
  }

  /** The public snapshot sent to the page — never exposes paths on disk. */
  toJSON() {
    return {
      id: this.id,
      revision: this.revision,
      status: this.status,
      stage: this.stage,
      progress: this.progress,
      speed: this.speed,
      eta: this.eta,
      title: this.title,
      author: this.author,
      thumbnail: this.thumbnail,
      request: this.request,
      fileName: this.result?.fileName ?? null,
      size: this.result?.size ?? null,
      error: this.error,
      createdAt: this.createdAt,
    };
  }
}
