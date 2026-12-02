import { api } from './api.js';
import { createDotField } from './dots.js';
import { createDownloadQueue } from './downloadQueue.js';
import { showEngineStatus } from './engineStatus.js';
import { createFlyout } from './flyout.js';
import { createMediaPane } from './mediaPane.js';
import { playWithWordmark } from './motion.js';
import { createNavigation } from './navigation.js';
import { MEDIA_PLATFORMS } from './platforms.js';
import { createSunoPane } from './sunoPane.js';

const PLATFORMS = ['suno', ...MEDIA_PLATFORMS.map(({ id }) => id)];

const dots = createDotField(document.querySelector('.dots'));
const queue = createDownloadQueue(document.getElementById('download-queue'));
const flyout = createFlyout(document.getElementById('downloads-flyout'), { onToggle: refreshDim });
const panes = {};
const navigation = createNavigation({
  ids: PLATFORMS,
  tablist: document.querySelector('.gn-links'),
  rail: document.querySelector('.rail'),
  onChange(activeId, direction) {
    for (const [id, pane] of Object.entries(panes)) {
      if (id !== activeId) pane.deactivate?.();
    }
    dots.show(activeId, direction);
    refreshDim();
  },
});

/**
 * Analyses a link and shows it on its platform's page — a YouTube link
 * pasted on the Suno page simply turns the page to YouTube.
 */
async function analyze(url) {
  dots.setBusy(true);
  refreshDim(true);
  try {
    const media = await api.resolve(url);
    navigation.select(media.provider);
    const pane = panes[media.provider];
    pane.show(media);
    pane.preview.scrollIntoView({ behavior: 'smooth', block: 'start' });
  } catch (error) {
    if (error.code === 'AUTH_REQUIRED') {
      navigation.select('instagram');
      panes.instagram.openSession();
    }
    throw error;
  } finally {
    dots.setBusy(false);
    setTimeout(refreshDim);
  }
}

/** The logo steps back while there is something to read on top of it. */
function refreshDim(force = false) {
  const pane = panes[navigation.current()];
  dots.setDim(force === true || flyout?.isOpen() || Boolean(pane?.hasResult()));
}

panes.suno = createSunoPane(document.getElementById('pane-suno'), { analyze, queue });
for (const platform of MEDIA_PLATFORMS) {
  panes[platform.id] = createMediaPane(document.getElementById(`pane-${platform.id}`), platform, { analyze, queue });
}

// ⌘V / Ctrl+V anywhere outside a text field pastes the link and analyses it.
document.addEventListener('paste', (event) => {
  if (event.target.closest?.('input, textarea, select, [contenteditable]')) return;
  const text = event.clipboardData?.getData('text')?.trim();
  if (!text) return;
  event.preventDefault();
  panes[navigation.current()].analyze(text);
});

// A click on empty background sends a ripple through the dots.
document.addEventListener('pointerdown', (event) => {
  if (event.target.closest('button, a, input, textarea, select, label, summary, .result, .flyout, .globalnav')) return;
  dots.ripple(event.clientX, event.clientY);
});

const pasteKey = /Mac|iPhone|iPad/.test(navigator.userAgentData?.platform || navigator.platform) ? '⌘V' : 'Ctrl V';
for (const node of document.querySelectorAll('[data-paste-key]')) node.textContent = pasteKey;

navigation.restore();
showEngineStatus();
playWithWordmark(document.querySelector('.wordmark'));
