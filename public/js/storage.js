/**
 * localStorage that never throws. Private windows or blocked storage just
 * mean the page forgets preferences — nothing breaks.
 */
export const storage = {
  read(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw === null ? fallback : JSON.parse(raw);
    } catch {
      return fallback;
    }
  },

  write(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {
      // Not persisted; the page keeps working.
    }
  },
};
