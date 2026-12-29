import { reserveDrawing } from '@/data';
import type { Id } from '@/domain';
import { updatePicture } from './picture';

/** Another tab may only be making the picture, which takes a moment. */
const PATIENCE = 2_000;

/** For drawing in it, at once. Null when another tab is drawing. */
export async function reserve(id: Id): Promise<(() => void) | null> {
  const until = performance.now() + PATIENCE;
  for (;;) {
    const release = await reserveDrawing(id, { isUrgent: true });
    if (release || performance.now() > until) return release;
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
}

/** Gives the drawing back, with a picture of what was drawn. */
export async function giveBack(id: Id, release: () => void): Promise<void> {
  // The canvas is removed right after this, and still has to save what was drawn last.
  await Promise.resolve();
  try {
    await updatePicture(id);
  } catch (error) {
    // The drawing itself is saved. Another attempt is made when it is shown.
    console.warn(error);
  }
  release();
}
