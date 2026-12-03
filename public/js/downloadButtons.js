import { animateEnqueue } from './motion.js';

/**
 * Download buttons (`[data-format]`) that follow their own job, the way a
 * track does in Apple Music: arrow → progress ring → check mark. Each
 * button's `.dl-state` slot receives the glyphs from #dl-state-template.
 *
 * @param {HTMLElement} root  where the buttons live
 * @param {object} options
 * @param {{ enqueue: Function, watch: Function }} options.queue
 * @param {(format: string) => object | null} options.request  the job request for a format
 * @param {() => string | undefined} options.artwork  cover that flies into the Downloads button
 */
export function bindDownloadButtons(root, { queue, request, artwork }) {
  const glyphs = document.getElementById('dl-state-template');
  for (const slot of root.querySelectorAll('.dl-state')) {
    slot.setAttribute('aria-hidden', 'true');
    slot.append(glyphs.content.cloneNode(true));
    if (slot.dataset.idleIcon) slot.querySelector('.dl-idle use').setAttribute('href', `#${slot.dataset.idleIcon}`);
  }

  const watching = new Map(); // button → stop watching

  root.addEventListener('click', async (event) => {
    const button = event.target.closest('[data-format]');
    if (!button || !root.contains(button) || button.dataset.state === 'active') return;

    const payload = request(button.dataset.format);
    if (!payload) return;

    setState(button, 'active', null);
    const job = await queue.enqueue(payload, button.dataset.delivery);
    if (!job) {
      setState(button, 'idle');
      return;
    }
    animateEnqueue(button, artwork());
    watching.get(button)?.();
    watching.set(button, queue.watch(job.id, (update) => follow(button, update)));
  });

  return {
    /** A different link is on screen: every button goes back to rest. */
    reset() {
      for (const stop of watching.values()) stop();
      watching.clear();
      for (const button of root.querySelectorAll('[data-format]')) setState(button, 'idle');
    },
  };
}

function follow(button, job) {
  if (!job) setState(button, 'idle');
  else if (job.status === 'done') setState(button, 'done');
  else if (job.status === 'failed' || job.status === 'canceled') setState(button, 'failed');
  else setState(button, 'active', job.progress == null ? null : job.progress * 100);
}

function setState(button, state, percent = null) {
  button.dataset.state = state;
  button.dataset.indeterminate = String(state === 'active' && percent === null);
  button.style.setProperty('--p', String(Math.round(percent ?? 0)));
}
