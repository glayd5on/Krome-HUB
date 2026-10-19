import { api } from './api.js';

/**
 * Fills every `[data-engine]` row with the FFmpeg / yt-dlp version found on this machine.
 * On a server, also swaps the "this computer" copy (and shows "Sair" behind a password).
 */
export async function showEngineStatus() {
  const rows = [...document.querySelectorAll('[data-engine]')];
  const render = (row, state, text) => {
    row.dataset.state = state;
    row.querySelector('.engine-version').textContent = text;
  };

  try {
    const { tools, server, login } = await api.health();
    if (server) {
      for (const node of document.querySelectorAll('[data-where]')) node.textContent = node.dataset.where;
    }
    document.querySelector('[data-logout]').hidden = !login;
    for (const row of rows) {
      const version = tools[row.dataset.engine];
      render(row, version ? 'ok' : 'missing', version ?? 'não encontrado');
    }
  } catch {
    for (const row of rows) render(row, 'error', 'servidor offline');
  }
}
