/**
 * Hub do Editor — local downloader for Suno AI, YouTube, Instagram and TikTok.
 *
 *   node server.js          start the server
 *   node server.js --open   start it and open the browser (used by the "Abrir no …" launchers)
 *
 * On a server: HOST=0.0.0.0 and DATA_DIR; HUB_PASSWORD optional (see Dockerfile and README).
 */

import { spawn } from 'node:child_process';
import { createApp } from './src/app.js';
import { config } from './src/config.js';
import { JobQueue } from './src/jobs/JobQueue.js';
import { refreshBundledYtDlp, useBundledTools } from './src/media/bundledTools.js';
import { detectTools } from './src/media/tools.js';
import { createProviders } from './src/providers/index.js';
import { createCookieFile } from './src/providers/media/cookieFile.js';

const url = `http://localhost:${config.port}`;
const shouldOpenBrowser = process.argv.includes('--open');
const isLoopback = ['127.0.0.1', 'localhost', '::1'].includes(config.host);

// The tools shipped in bin/ come first, so the app needs nothing installed.
const bundled = useBundledTools(config.bundledToolsDir);
const tools = await detectTools();
const jobs = await JobQueue.create({ workRoot: config.workDir, ...config.jobs });
const instagramCookies = createCookieFile({
  filePath: config.instagramCookiesFile,
  domain: 'instagram.com',
  requiredCookie: 'sessionid',
});
const providers = createProviders({ metadataTtlMs: config.metadataTtlMs, instagramCookies });
const app = createApp({ providers, jobs, tools, instagramCookies });

const server = app.listen(config.port, config.host, () => {
  printBanner();
  if (shouldOpenBrowser) openBrowser(url);
  if (bundled) {
    refreshBundledYtDlp(config.bundledToolsDir).then((report) => {
      if (report) console.log(`  yt-dlp: ${report}`);
    });
  }
});

server.on('error', (error) => {
  if (error.code !== 'EADDRINUSE') throw error;
  console.log(`A porta ${config.port} já está em uso — o Hub do Editor provavelmente já está aberto.`);
  if (shouldOpenBrowser) openBrowser(url);
  process.exit(0);
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.once(signal, async () => {
    console.log('\nEncerrando o Hub do Editor…');
    server.close();
    await jobs.dispose();
    process.exit(0);
  });
}

function printBanner() {
  const status = (version) => version ?? 'NÃO ENCONTRADO';
  console.log([
    '',
    '  HUB DO EDITOR',
    '  Suno AI · YouTube · Instagram · TikTok',
    '',
    `  FFmpeg  ${status(tools.ffmpeg)}`,
    `  yt-dlp  ${status(tools.ytDlp)}`,
    bundled ? '  Ferramentas da pasta bin/: nada para instalar.' : '  Ferramentas instaladas neste computador.',
    '',
    ...(isLoopback
      ? [`  Aberto em ${url}`, '  Feche esta janela (ou Ctrl+C) para encerrar.']
      : [`  Ouvindo em ${config.host}:${config.port}`]),
    config.password ? '  Login com senha (HUB_PASSWORD) ativado.' : null,
    !isLoopback && !config.password ? '  Sem senha: qualquer pessoa com o endereço abre o HUB.' : null,
    '',
  ].filter((line) => line !== null).join('\n'));

  if (!tools.ffmpeg || !tools.ytDlp) {
    console.warn('  ⚠ Instale as ferramentas que faltam e adicione-as ao PATH antes de baixar.\n');
  }
}

function openBrowser(target) {
  const [command, args] = {
    win32: ['cmd', ['/c', 'start', '', target]],
    darwin: ['open', [target]],
  }[process.platform] ?? ['xdg-open', [target]];

  spawn(command, args, { detached: true, stdio: 'ignore', windowsHide: true }).unref();
}
