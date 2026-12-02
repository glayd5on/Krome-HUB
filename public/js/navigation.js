import { storage } from './storage.js';

const STORAGE_KEY = 'krome-hub:tab';
const LEAVE_MS = 280;
const COOLDOWN_MS = 560;
const SWIPE_PX = 60;
const WHEEL_PX = 70;
const SKIP_GESTURES = 'input, textarea, select, [contenteditable], .recents, .flyout';
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');

/**
 * Moving between the platforms as an endless loop — from the top nav (Apple's global nav, with a
 * small dot under the current item), the title rail (neighbours peek in on
 * both sides), the ← → keys, a horizontal swipe or a trackpad scroll.
 * Every move plays like a page change: the old page slides out and the new
 * one slides in, in the direction of travel.
 */
export function createNavigation({ ids, tablist, rail, onChange }) {
  const tabs = [...tablist.querySelectorAll('[role="tab"]')];
  const indicator = tablist.querySelector('.gn-dot');
  const railItems = [...rail.querySelectorAll('[data-platform]')];
  const paneOf = (id) => document.getElementById(tabs.find((tab) => tab.dataset.platform === id).getAttribute('aria-controls'));
  const leaving = new Map(); // pane → timer that hides it once it has slid out
  let index = -1;
  let indicatorX = null;
  let lastMove = 0;

  function select(id, { direction, focus = false } = {}) {
    const next = Math.max(0, ids.indexOf(id));
    if (next === index) return;
    const previous = index;
    const first = previous < 0;
    const travel = direction ?? shortestTravel(previous, next, ids.length);
    index = next;
    lastMove = performance.now();

    for (const tab of tabs) {
      const selected = tab.dataset.platform === ids[next];
      tab.setAttribute('aria-selected', String(selected));
      tab.tabIndex = selected ? 0 : -1;
      if (selected && focus) tab.focus();
    }

    switchPane(first ? null : paneOf(ids[previous]), paneOf(ids[next]), travel);
    placeRail(travel, first);
    moveIndicator(first);
    document.body.dataset.platform = ids[next];
    storage.write(STORAGE_KEY, ids[next]);
    onChange?.(ids[next], first ? 0 : travel);
  }

  /** One step along the loop; wraps around at both ends. */
  function move(step, options) {
    if (performance.now() - lastMove < COOLDOWN_MS) return;
    select(ids[(index + step + ids.length) % ids.length], { direction: step, ...options });
  }

  function switchPane(old, next, travel) {
    if (old) {
      old.inert = true;
      old.dataset.motion = travel > 0 ? 'leave-left' : 'leave-right';
      clearTimeout(leaving.get(old));
      leaving.set(old, setTimeout(() => {
        old.hidden = true;
        old.inert = false;
        delete old.dataset.motion;
      }, reducedMotion.matches ? 0 : LEAVE_MS));
    }
    clearTimeout(leaving.get(next));
    next.inert = false;
    delete next.dataset.motion;
    next.hidden = false;
    void next.offsetWidth; // restart the entrance animation
    if (old) next.dataset.motion = travel > 0 ? 'enter-right' : 'enter-left';
  }

  /** The title rail: the current name in the middle, its neighbours small on either side. */
  function placeRail(travel, instant) {
    for (const item of railItems) {
      const offset = (ids.indexOf(item.dataset.platform) - index + ids.length) % ids.length;
      const position = offset === ids.length - 1 ? -1 : Math.min(2, offset);
      const before = item.dataset.pos === undefined ? position : Number(item.dataset.pos);
      item.setAttribute('aria-hidden', String(position !== 0));
      if (instant) {
        setPosition(item, position, false);
        continue;
      }

      // A name leaving on the left keeps going left instead of flying across to the far right.
      const target = travel > 0 && before === -1 && position === 2 ? -2 : position;
      if ((before === -2 && target > 0) || (before === 2 && target < 0)) {
        // It's parked out of sight on the wrong side: hop over unseen, then slide in.
        setPosition(item, target > 0 ? 2 : -2, false);
        requestAnimationFrame(() => setPosition(item, target, true));
      } else {
        setPosition(item, target, true);
      }
    }
  }

  function setPosition(item, position, animate) {
    item.style.transition = animate ? '' : 'none';
    item.dataset.pos = String(position);
    if (!animate) {
      void item.offsetWidth;
      item.style.transition = '';
    }
  }

  /** The dot under the current nav item stretches as it travels, then settles. */
  function moveIndicator(instant) {
    const tab = tabs[index];
    const x = tab.offsetLeft + tab.offsetWidth / 2;
    const from = indicatorX;
    indicatorX = x;
    indicator.style.transform = `translateX(${x}px)`;
    if (instant || from === null || reducedMotion.matches) return;
    const stretch = 1 + Math.min(5, Math.abs(x - from) / 24);
    indicator.animate([
      { transform: `translateX(${from}px) scaleX(1)` },
      { transform: `translateX(${(from + x) / 2}px) scaleX(${stretch})`, offset: 0.4 },
      { transform: `translateX(${x}px) scaleX(1)` },
    ], { duration: 560, easing: 'cubic-bezier(0.3, 1.15, 0.5, 1)' });
  }

  tablist.addEventListener('click', (event) => {
    const tab = event.target.closest('[role="tab"]');
    if (tab) select(tab.dataset.platform);
  });

  tablist.addEventListener('keydown', (event) => {
    const steps = { ArrowRight: 1, ArrowLeft: -1 };
    if (event.key in steps) {
      event.preventDefault();
      lastMove = 0;
      move(steps[event.key], { focus: true });
    } else if (event.key === 'Home' || event.key === 'End') {
      event.preventDefault();
      select(ids[event.key === 'Home' ? 0 : ids.length - 1], { focus: true });
    }
  });

  rail.addEventListener('click', (event) => {
    const item = event.target.closest('[data-platform]');
    if (!item) return;
    const position = Number(item.dataset.pos);
    if (position === 1 || position === -1) {
      lastMove = 0;
      move(position);
    }
  });

  // ← → anywhere outside a text field.
  document.addEventListener('keydown', (event) => {
    if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return;
    if (event.target.closest?.(`${SKIP_GESTURES}, [role="tablist"]`)) return;
    if (event.key === 'ArrowRight') move(1);
    else if (event.key === 'ArrowLeft') move(-1);
  });

  // Trackpad: a deliberate sideways scroll turns the page.
  let wheelTotal = 0;
  let wheelReset = 0;
  addEventListener('wheel', (event) => {
    if (Math.abs(event.deltaX) <= Math.abs(event.deltaY) * 1.2) return;
    if (event.target.closest?.(SKIP_GESTURES)) return;
    wheelTotal += event.deltaX;
    clearTimeout(wheelReset);
    wheelReset = setTimeout(() => { wheelTotal = 0; }, 220);
    if (Math.abs(wheelTotal) > WHEEL_PX) {
      move(wheelTotal > 0 ? 1 : -1);
      wheelTotal = 0;
    }
  }, { passive: true });

  // Touch: swipe sideways.
  let swipe = null;
  addEventListener('pointerdown', (event) => {
    swipe = event.pointerType === 'touch' && !event.target.closest?.(SKIP_GESTURES)
      ? { x: event.clientX, y: event.clientY } : null;
  }, { passive: true });
  addEventListener('pointerup', (event) => {
    if (!swipe) return;
    const dx = event.clientX - swipe.x;
    const dy = event.clientY - swipe.y;
    swipe = null;
    if (Math.abs(dx) > SWIPE_PX && Math.abs(dy) < Math.abs(dx) * 0.6) move(dx < 0 ? 1 : -1);
  }, { passive: true });

  new ResizeObserver(() => {
    if (index >= 0) {
      indicatorX = null;
      moveIndicator(true);
    }
  }).observe(tablist);

  return {
    select,
    next: () => move(1),
    previous: () => move(-1),
    current: () => ids[index],
    /** Re-opens the platform used last time. */
    restore: () => select(storage.read(STORAGE_KEY, ids[0])),
  };
}

/** +1 or −1, whichever way round the loop is shorter. */
function shortestTravel(from, to, length) {
  if (from < 0) return 0;
  const forward = (to - from + length) % length;
  return forward <= length / 2 ? 1 : -1;
}
