import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { once } from 'node:events';
import { JobQueue } from '../src/jobs/JobQueue.js';

let workRoot;
let queue;

beforeEach(async () => {
  workRoot = await mkdtemp(path.join(os.tmpdir(), 'krome-jobs-'));
  queue = await JobQueue.create({ workRoot, concurrency: 1, retentionMs: 60_000 });
});

afterEach(async () => {
  await queue.dispose();
  await rm(workRoot, { recursive: true, force: true });
});

/** A job that waits until the returned `finish()` is called, or fails when canceled. */
function controllableJob() {
  let finish;
  const finished = new Promise((resolve) => { finish = resolve; });
  const run = async (task) => {
    await Promise.race([
      finished,
      new Promise((resolve, reject) => task.signal.addEventListener('abort', () => reject(task.signal.reason))),
    ]);
    const filePath = task.file('result.txt');
    await writeFile(filePath, 'ok');
    return { filePath, fileName: 'result.txt' };
  };
  return { run, finish };
}

/** Resolves once job `id` reaches `status` (it may already be there: jobs start inside add()). */
const waitFor = (id, status) => new Promise((resolve) => {
  const current = queue.list().find((job) => job.id === id);
  if (current?.status === status) return resolve(current);

  const onUpdate = (job) => {
    if (job.id === id && job.status === status) {
      queue.off('update', onUpdate);
      resolve(job);
    }
  };
  queue.on('update', onUpdate);
});

describe('JobQueue', () => {
  it('runs jobs one at a time when concurrency is 1', async () => {
    const first = controllableJob();
    const second = controllableJob();
    const a = queue.add({ request: { url: 'a' }, run: first.run });
    const b = queue.add({ request: { url: 'b' }, run: second.run });

    await waitFor(a.id, 'running');
    assert.equal(queue.list().find((job) => job.id === b.id).status, 'queued');

    first.finish();
    const done = await waitFor(a.id, 'done');
    assert.equal(done.size, 2);
    await waitFor(b.id, 'running');
    second.finish();
    await waitFor(b.id, 'done');
  });

  it('keeps the result until the job is removed', async () => {
    const job = controllableJob();
    const { id } = queue.add({ request: { url: 'a' }, run: job.run });
    job.finish();
    await waitFor(id, 'done');

    const { filePath } = queue.resultOf(id);
    assert.ok(existsSync(filePath));

    queue.remove(id);
    assert.equal(queue.resultOf(id), null);
    await new Promise((resolve) => setTimeout(resolve, 100));
    assert.ok(!existsSync(filePath));
  });

  it('aborts a running job when it is removed', async () => {
    const job = controllableJob();
    const { id } = queue.add({ request: { url: 'a' }, run: job.run });
    await waitFor(id, 'running');

    const removed = once(queue, 'removed');
    assert.equal(queue.remove(id), true);
    assert.deepEqual((await removed)[0], { id });
    assert.equal(queue.list().length, 0);
  });

  it('reports failures with the error message', async () => {
    const { id } = queue.add({
      request: { url: 'a' },
      run: async () => { throw new Error('Vídeo indisponível.'); },
    });
    const failed = await waitFor(id, 'failed');
    assert.equal(failed.error, 'Vídeo indisponível.');
  });

  it('never exposes paths on disk', async () => {
    const job = controllableJob();
    const { id } = queue.add({ request: { url: 'a' }, run: job.run });
    job.finish();
    const done = await waitFor(id, 'done');
    assert.ok(!JSON.stringify(done).includes(workRoot.replaceAll('\\', '\\\\')));
  });
});
