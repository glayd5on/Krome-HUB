import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';

const STDERR_TAIL_LENGTH = 8_000;

export class ProcessError extends Error {
  constructor(command, exitCode, stderr) {
    const lastLine = stderr.trim().split(/\r?\n/).at(-1);
    super(`${command} falhou (código ${exitCode})${lastLine ? `: ${lastLine}` : ''}`);
    this.name = 'ProcessError';
    this.command = command;
    this.exitCode = exitCode;
    this.stderr = stderr;
  }
}

/**
 * Runs an external tool and resolves with its output once it exits cleanly.
 *
 * Output can also be consumed line by line while the process runs. Aborting
 * `signal` kills the whole process tree: yt-dlp spawns ffmpeg as a child, and
 * killing only the parent would leave ffmpeg running on Windows.
 */
export function runProcess(command, args, { signal, env, onStdoutLine, onStderrLine } = {}) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(signal.reason);

    const child = spawn(command, args, { windowsHide: true, env: env && { ...process.env, ...env } });
    let stdout = '';
    let stderr = '';

    child.stdout.setEncoding('utf8').on('data', (chunk) => { stdout += chunk; });
    child.stderr.setEncoding('utf8').on('data', (chunk) => {
      stderr = (stderr + chunk).slice(-STDERR_TAIL_LENGTH);
    });
    if (onStdoutLine) createInterface({ input: child.stdout }).on('line', onStdoutLine);
    if (onStderrLine) createInterface({ input: child.stderr }).on('line', onStderrLine);

    const kill = () => killTree(child);
    signal?.addEventListener('abort', kill, { once: true });

    child.once('error', (error) => {
      signal?.removeEventListener('abort', kill);
      reject(error.code === 'ENOENT'
        ? new Error(`"${command}" não foi encontrado. Verifique se está instalado e no PATH.`)
        : error);
    });

    child.once('close', (exitCode) => {
      signal?.removeEventListener('abort', kill);
      if (signal?.aborted) reject(signal.reason);
      else if (exitCode === 0) resolve({ stdout, stderr });
      else reject(new ProcessError(command, exitCode, stderr));
    });
  });
}

function killTree(child) {
  if (child.exitCode !== null || child.signalCode !== null) return;

  if (process.platform === 'win32') {
    spawn('taskkill', ['/pid', String(child.pid), '/t', '/f'], { windowsHide: true })
      .once('error', () => child.kill());
  } else {
    child.kill('SIGTERM');
  }
}
