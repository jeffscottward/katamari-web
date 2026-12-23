/** One item kind as the pickup card shows it. */
export interface PickupInfo {
  objectId: string;
  name: string;
  sizeCm: number;
  points: number;
  /** How many of this kind the player has collected in all games. */
  count: number;
  /** First one ever. */
  isNew: boolean;
}

/** Every card stays at least this long, so fast pickups never flicker. */
export const MIN_SHOW_MS = 550;
/** The card goes away this long after the last pickup. */
export const HOLD_MS = 2600;
/** First finds that may wait for their turn. */
const MAX_NEW = 3;

/**
 * Decides which pickup the card shows. First finds wait for their turn; of the ordinary pickups only the newest
 * waits, so the card is never far behind the ball.
 */
export class PickupQueue {
  current: PickupInfo | null = null;
  private since = 0;
  private hideAt = 0;
  private finds: PickupInfo[] = [];
  private latest: PickupInfo | null = null;

  push(info: PickupInfo, nowMs: number): void {
    if (this.current?.objectId === info.objectId) {
      // More of the same: the model stays, only the numbers change.
      this.current = { ...info, isNew: this.current.isNew };
      this.hideAt = nowMs + HOLD_MS;
      this.latest = null;
    } else if (this.finds.some((f) => f.objectId === info.objectId)) {
      this.finds = this.finds.map((f) => (f.objectId === info.objectId ? { ...info, isNew: true } : f));
    } else if (info.isNew) {
      this.finds = [...this.finds, info].slice(-MAX_NEW);
    } else {
      this.latest = info;
    }
  }

  /** Returns true when `current` is another item than before. */
  tick(nowMs: number): boolean {
    if (this.current && nowMs - this.since < MIN_SHOW_MS) return false;
    const next = this.finds.shift() ?? this.latest;
    if (next) {
      if (next === this.latest) this.latest = null;
      this.current = next;
      this.since = nowMs;
      this.hideAt = nowMs + HOLD_MS;
      return true;
    }
    if (!this.current || nowMs < this.hideAt) return false;
    this.current = null;
    return true;
  }

  clear(): void {
    this.current = null;
    this.finds = [];
    this.latest = null;
  }
}
