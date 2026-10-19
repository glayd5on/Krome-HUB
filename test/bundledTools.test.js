import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, utimes } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import { refreshBundledYtDlp, useBundledTools } from '../src/media/bundledTools.js';

let directory;

before(async () => {
  directory = await mkdtemp(path.join(os.tmpdir(), 'krome-bin-'));
});

after(async () => {
  await rm(directory, { recursive: true, force: true });
});

describe('bundled tools', () => {
  it('puts the bundled folder first on the PATH', () => {
    const env = { PATH: ['/usr/bin', '/bin'].join(path.delimiter) };
    assert.equal(useBundledTools(directory, env), true);
    assert.equal(env.PATH.split(path.delimiter)[0], directory);
    assert.ok(env.PATH.includes('/usr/bin'));
  });

  it('leaves the PATH alone when the folder is missing', () => {
    const env = { PATH: '/usr/bin' };
    assert.equal(useBundledTools(path.join(directory, 'nope'), env), false);
    assert.equal(env.PATH, '/usr/bin');
  });
});

describe('yt-dlp self-update', () => {
  const marker = () => path.join(directory, '.yt-dlp-atualizado');

  it('updates when it never has, and remembers when', async () => {
    const calls = [];
    const run = async (command, args) => {
      calls.push([command, ...args]);
      return { stdout: 'Latest version: stable@2026.10.01\nyt-dlp is up to date (stable@2026.10.01)\n' };
    };
    const report = await refreshBundledYtDlp(directory, { run });
    assert.deepEqual(calls, [['yt-dlp', '-U']]);
    assert.equal(report, 'yt-dlp is up to date (stable@2026.10.01)');
    assert.ok(await readFile(marker(), 'utf8'));
  });

  it('waits a week between updates', async () => {
    let ran = false;
    const run = async () => {
      ran = true;
      return { stdout: '' };
    };
    assert.equal(await refreshBundledYtDlp(directory, { run }), null);
    assert.equal(ran, false);

    const eightDaysAgo = new Date(Date.now() - 8 * 24 * 60 * 60 * 1000);
    await utimes(marker(), eightDaysAgo, eightDaysAgo);
    await refreshBundledYtDlp(directory, { run });
    assert.equal(ran, true);
  });

  it('keeps the current version when the update fails (offline)', async () => {
    await rm(marker(), { force: true });
    const run = async () => {
      throw new Error('getaddrinfo ENOTFOUND github.com');
    };
    assert.equal(await refreshBundledYtDlp(directory, { run }), null);
    await assert.rejects(readFile(marker(), 'utf8'));
  });
});
