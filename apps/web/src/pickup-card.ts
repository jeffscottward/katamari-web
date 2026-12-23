import type { KatamariGame } from '@jeffscottward/katamari-engine';
import type { PickupInfo } from './pickup-queue.js';
import { PickupQueue } from './pickup-queue.js';

interface CardElements {
  card: HTMLElement;
  /** Empty box; the game draws the turning model there, on its own canvas. */
  model: HTMLElement;
  badge: HTMLElement;
  name: HTMLElement;
  meta: HTMLElement;
}

/** The corner card that shows what the ball has just picked up. */
export class PickupCard {
  private readonly queue = new PickupQueue();

  constructor(
    private readonly game: KatamariGame,
    private readonly els: CardElements,
  ) {
    // The model must follow its box when the phone turns or the window changes.
    new ResizeObserver(() => {
      if (this.queue.current) this.placeModel();
    }).observe(document.documentElement);
  }

  push(info: PickupInfo): void {
    this.queue.push(info, performance.now());
  }

  /** Call once per frame. The page is only touched when something changes. */
  update(): void {
    if (this.queue.tick(performance.now())) {
      this.els.card.classList.toggle('visible', this.queue.current !== null);
      this.placeModel();
    }
    const { current } = this.queue;
    if (current) this.write(current);
  }

  clear(): void {
    this.queue.clear();
    this.els.card.classList.remove('visible');
    this.game.showItem(null);
  }

  private write({ name, sizeCm, points, count, isNew }: PickupInfo): void {
    const { badge, name: nameEl, meta } = this.els;
    const size = sizeCm > 0 ? `${sizeCm.toFixed(1)} cm · ` : '';
    setText(nameEl, name);
    setText(meta, `${size}+${points} pts`);
    setText(badge, isNew ? 'New!' : count > 1 ? `×${count}` : '');
    badge.classList.toggle('new', isNew);
  }

  private placeModel(): void {
    const { current } = this.queue;
    if (!current) {
      this.game.showItem(null);
      return;
    }
    const { x, y, width, height } = this.els.model.getBoundingClientRect();
    this.game.showItem({ objectId: current.objectId, rect: { x, y, width, height } });
  }
}

function setText(el: HTMLElement, text: string): void {
  if (el.textContent !== text) el.textContent = text;
}
