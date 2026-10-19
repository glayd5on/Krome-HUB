/*
 * DOM helpers. Text from the internet (titles, captions, channel names) is
 * only ever inserted as text — never as HTML — so it can't inject markup.
 */

const SVG_NS = 'http://www.w3.org/2000/svg';

/** Every `[data-ref]` element under `root`, keyed by its ref name. */
export function refs(root) {
  return Object.fromEntries(
    [...root.querySelectorAll('[data-ref]')].map((node) => [node.dataset.ref, node]),
  );
}

/** A fresh copy of a <template>'s content. */
export function cloneTemplate(id) {
  return document.getElementById(id).content.cloneNode(true);
}

/** Tiny element factory: `el('li', { class: 'badge' }, 'texto')`. Children become text or nodes. */
export function el(tag, attributes = {}, ...children) {
  const node = document.createElement(tag);
  for (const [name, value] of Object.entries(attributes)) {
    if (value == null || value === false) continue;
    node.setAttribute(name, value === true ? '' : value);
  }
  node.append(...children.flat().filter((child) => child != null && child !== false));
  return node;
}

/** An `<svg class="icon">` that uses one of the page's `<symbol>`s. */
export function icon(id, className = 'icon') {
  const svg = document.createElementNS(SVG_NS, 'svg');
  const use = document.createElementNS(SVG_NS, 'use');
  svg.setAttribute('class', className);
  svg.setAttribute('aria-hidden', 'true');
  use.setAttribute('href', `#${id}`);
  svg.append(use);
  return svg;
}

/** Only http(s) links may become hrefs — scraped data can't smuggle in `javascript:` URLs. */
export function safeHttpUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : null;
  } catch {
    return null;
  }
}

export function setImage(image, src) {
  if (src) image.src = src;
  else image.removeAttribute('src');
}

/** Asks the browser to save a same-origin file. */
export function saveFile(url) {
  const link = el('a', { href: url, download: true, hidden: true });
  document.body.append(link);
  link.click();
  link.remove();
}
