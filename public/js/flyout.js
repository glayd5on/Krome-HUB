/**
 * The Downloads flyout: like the bag on apple.com, it drops down from the
 * global nav and softly blurs the page behind it.
 */
export function createFlyout(root, { onToggle } = {}) {
  const toggles = [...document.querySelectorAll('[data-flyout-toggle]')];
  const isOpen = () => root.dataset.open === 'true';

  function set(open) {
    if (open === isOpen()) return;
    root.dataset.open = String(open);
    root.inert = !open;
    document.body.toggleAttribute('data-flyout-open', open);
    for (const toggle of toggles) toggle.setAttribute('aria-expanded', String(open));
    if (open) root.focus({ preventScroll: true });
    onToggle?.(open);
  }

  root.inert = true;
  document.addEventListener('click', (event) => {
    if (event.target.closest('[data-flyout-toggle]')) {
      set(!isOpen());
    } else if (event.target.closest('[data-open-batch]')) {
      set(true);
      const batch = root.querySelector('.batch');
      batch.open = true;
      batch.querySelector('textarea')?.focus();
    } else if (event.target.closest('[data-close-flyout]')) {
      set(false);
    }
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && isOpen()) set(false);
  });

  return { open: () => set(true), close: () => set(false), isOpen };
}
