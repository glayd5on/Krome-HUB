import { el } from './dom.js';

/*
 * Decorative motion. Nothing here is needed for the hub to work, and the
 * movement is skipped when the system asks for reduced motion.
 */
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const FLIGHT_MS = 720;

/**
 * The artwork arcs from the pressed button into the Downloads button in the
 * nav (like Safari's download animation), which bounces when it lands.
 */
export function animateEnqueue(button, artwork) {
  const target = [...document.querySelectorAll('[data-downloads-indicator]')]
    .find((candidate) => candidate.getClientRects().length > 0);
  if (!target) return;
  if (reducedMotion.matches) {
    bump(target);
    return;
  }

  const size = 44;
  const from = (button.querySelector('.dl-state') ?? button).getBoundingClientRect();
  const to = target.getBoundingClientRect();
  const start = { x: from.left + from.width / 2 - size / 2, y: from.top + from.height / 2 - size / 2 };
  const end = { x: to.left + to.width / 2 - size / 2, y: to.top + to.height / 2 - size / 2 };

  // Horizontal and vertical travel use different curves, so the path is an arc:
  // the vertical easing first overshoots the other way, then rises into the nav.
  const card = el('div', { class: 'fly-y' }, artwork ? el('img', { src: artwork, alt: '' }) : null);
  const carrier = el('div', { class: 'fly-x', 'aria-hidden': 'true' }, card);
  document.body.append(carrier);

  carrier.animate(
    [{ transform: `translateX(${start.x}px)` }, { transform: `translateX(${end.x}px)` }],
    { duration: FLIGHT_MS, easing: 'cubic-bezier(0.35, 0, 0.65, 1)', fill: 'forwards' },
  );
  const flight = card.animate(
    [
      { transform: `translateY(${start.y}px) scale(1)`, opacity: 1 },
      { transform: `translateY(${end.y}px) scale(0.3)`, opacity: 0.5 },
    ],
    { duration: FLIGHT_MS, easing: `cubic-bezier(0.45, ${end.y > start.y ? -0.6 : -0.35}, 0.75, 1)`, fill: 'forwards' },
  );
  flight.onfinish = flight.oncancel = () => {
    carrier.remove();
    bump(target);
  };
}

function bump(target) {
  target.classList.remove('is-bumping');
  void target.offsetWidth; // restarts the animation when downloads are added in a row
  target.classList.add('is-bumping');
  setTimeout(() => target.classList.remove('is-bumping'), 600);
}

/**
 * Now and then the wordmark plays: the "e" of "editor" turns upside down
 * for a moment — a wink at the reference wordmark — or the letters wave.
 */
export function playWithWordmark(wordmark) {
  if (reducedMotion.matches) return;
  const schedule = () => setTimeout(play, 14000 + Math.random() * 22000);
  const play = () => {
    if (!document.hidden) {
      const kind = Math.random() < 0.6 ? 'flip' : 'wave';
      wordmark.dataset.play = kind;
      setTimeout(() => delete wordmark.dataset.play, kind === 'flip' ? 2600 : 1400);
    }
    schedule();
  };
  schedule();
}
