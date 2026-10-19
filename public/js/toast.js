const VISIBLE_MS = 4500;
const ICONS = { info: 'icon-info', success: 'icon-check', error: 'icon-alert' };
let hideTimer;

/** Shows a message in the "Dynamic Island" at the top of the page. Tones: info, success, error. */
export function toast(message, { tone = 'info' } = {}) {
  const node = document.getElementById('toast');
  const wasVisible = node.classList.contains('is-visible');

  node.querySelector('.toast-text').textContent = message;
  node.querySelector('.toast-icon use').setAttribute('href', `#${ICONS[tone] ?? ICONS.info}`);
  node.dataset.tone = tone;
  node.classList.add('is-visible');

  // A new message while one is already showing: the island gives a little squeeze.
  if (wasVisible) {
    node.animate([{ scale: '1' }, { scale: '0.94' }, { scale: '1' }], { duration: 420, easing: 'ease-out' });
  }

  clearTimeout(hideTimer);
  hideTimer = setTimeout(() => node.classList.remove('is-visible'), VISIBLE_MS);
}

export function toastError(error) {
  toast(error?.message ?? String(error), { tone: 'error' });
}
