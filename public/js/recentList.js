import { cloneTemplate, refs, setImage } from './dom.js';
import { storage } from './storage.js';

const LIMIT = 8;

/** "Recentes" for one platform: small pills under the link field, kept in this browser's localStorage. */
export class RecentList {
  #section;
  #list;
  #storageKey;
  #onOpen;

  /**
   * @param {HTMLElement} section  empty container to render into
   * @param {{ platform: string, onOpen: (url: string) => void }} options
   */
  constructor(section, { platform, onOpen }) {
    section.append(cloneTemplate('history-template'));
    const ui = refs(section);

    this.#section = section;
    this.#list = ui.list;
    this.#storageKey = `krome-hub:recent:${platform}`;
    this.#onOpen = onOpen;

    ui.clear.addEventListener('click', () => this.#save([]));
    this.#render();
  }

  add({ url, title, subtitle, thumbnail }) {
    const others = this.#items().filter((item) => item.url !== url);
    this.#save([{ url, title, subtitle, thumbnail }, ...others].slice(0, LIMIT));
  }

  #items() {
    const items = storage.read(this.#storageKey, []);
    return Array.isArray(items) ? items : [];
  }

  #save(items) {
    storage.write(this.#storageKey, items);
    this.#render();
  }

  #render() {
    const items = this.#items();
    this.#section.hidden = items.length === 0;
    this.#list.replaceChildren(...items.map((item) => this.#renderItem(item)));
  }

  #renderItem(item) {
    const fragment = cloneTemplate('history-item-template');
    const ui = refs(fragment);

    ui.title.textContent = item.title;
    ui.subtitle.textContent = item.subtitle ?? '';
    ui.open.title = item.url;
    setImage(ui.thumb, item.thumbnail);

    ui.open.addEventListener('click', () => this.#onOpen(item.url));
    ui.remove.addEventListener('click', () => {
      this.#save(this.#items().filter((other) => other.url !== item.url));
    });
    return fragment;
  }
}
