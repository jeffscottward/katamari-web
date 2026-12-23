import type { KatamariGame, ThumbnailKind } from '@jeffscottward/katamari-engine';
import { h } from './dom.js';

/** Pictures of items for the cards inside `root`. One is drawn at a time, and only for cards that scroll into view. */
export function createThumbs(game: KatamariGame, root: HTMLElement) {
  const pictures = new Map<string, Promise<string>>();
  let queue: Promise<unknown> = Promise.resolve();

  const sameItem = (kind: string, id: string) =>
    [...root.querySelectorAll<HTMLImageElement>('img.mod-thumb')].filter((el) => el.dataset.kind === kind && el.dataset.id === id);

  const watcher = new IntersectionObserver((seen) => {
    for (const entry of seen) {
      if (!entry.isIntersecting) continue;
      const img = entry.target as HTMLImageElement;
      watcher.unobserve(img);
      const { kind, id } = img.dataset as { kind: ThumbnailKind; id: string };
      const key = `${kind}|${id}`;
      let picture = pictures.get(key);
      if (!picture) {
        // A picture costs milliseconds, so none is made when the player has gone back to the game meanwhile.
        const isWanted = () => root.getClientRects().length > 0 && sameItem(kind, id).length > 0;
        const job = queue.then(() => (isWanted() ? game.renderThumbnail(kind, id) : ''));
        picture = job.catch(() => '');
        // One picture per frame: each reads pixels back from the GPU.
        queue = picture.then(() => new Promise(requestAnimationFrame));
        pictures.set(key, picture);
      }
      void picture.then((url) => {
        if (!url) pictures.delete(key);
        // The cards may have been drawn again meanwhile.
        else for (const el of [img, ...sameItem(kind, id)]) el.src = url;
      });
    }
  });

  return {
    thumb: (kind: ThumbnailKind, id: string): HTMLImageElement => {
      const img = h('img', { class: 'mod-thumb', alt: '', 'data-kind': kind, 'data-id': id, width: 96, height: 96 });
      watcher.observe(img);
      return img;
    },
    /** Forgets all pictures, because the content they show may have changed. */
    clear: () => pictures.clear(),
  };
}
