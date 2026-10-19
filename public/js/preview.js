import { setImage } from './dom.js';

/** Pieces shared by every page's preview. */

export function showCover(ui, src) {
  setImage(ui.cover, src);
}

/**
 * Shows the loading skeleton while `analyze` runs. If the link turned out to
 * belong to another tab, or failed, whatever this tab was showing comes back.
 */
export async function withSkeleton({ skeleton, preview }, analyze) {
  const previewWasVisible = !preview.hidden;
  skeleton.hidden = false;
  preview.hidden = true;

  try {
    await analyze();
  } finally {
    skeleton.hidden = true;
    if (preview.hidden) preview.hidden = !previewWasVisible;
  }
}
