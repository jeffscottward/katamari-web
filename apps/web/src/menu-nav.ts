export type MoveDirection = 'left' | 'right' | 'up' | 'down';

export interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/**
 * Index of the control that an arrow key or the D-pad goes to from `at`: the nearest one in that direction, or -1.
 * Boxes that overlap on the other axis are straight ahead, whatever their size.
 */
export function nextControl(boxes: readonly Box[], at: number, dir: MoveDirection): number {
  const from = boxes[at];
  if (!from) return -1;
  const sideways = dir === 'left' || dir === 'right';
  const sign = dir === 'right' || dir === 'down' ? 1 : -1;
  const middle = (b: Box, x: boolean) => (x ? b.left + b.right : b.top + b.bottom) / 2;
  let best = -1;
  let bestCost = Infinity;
  boxes.forEach((b, i) => {
    const along = (middle(b, sideways) - middle(from, sideways)) * sign;
    if (i === at || along <= 4) return;
    const across = sideways ? Math.max(b.top - from.bottom, from.top - b.bottom, 0) : Math.max(b.left - from.right, from.left - b.right, 0);
    // Left and right stay in the row.
    if (sideways && across > 0) return;
    const cost = along + across * 2 + Math.abs(middle(b, !sideways) - middle(from, !sideways)) * 0.1;
    if (cost < bestCost) {
      bestCost = cost;
      best = i;
    }
  });
  return best;
}

const CONTROLS = 'button:not([disabled]), a[href], select:not([disabled]), input:not([disabled]), textarea:not([disabled])';

/** The controls of a screen that can be used now, in page order. */
export function reachable(root: HTMLElement): HTMLElement[] {
  return [...root.querySelectorAll<HTMLElement>(CONTROLS)].filter((el) => el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden');
}

const scrollerOf = (el: Element) => el.closest<HTMLElement>('.sheet-body');
const SCROLL_STEP_PX = 140;

/** What is scrolled out of sight counts as lying at the edge of its area, not below the action bar. */
const visibleBox = (el: HTMLElement): Box => {
  const b = el.getBoundingClientRect();
  const area = scrollerOf(el)?.getBoundingClientRect();
  if (!area) return b;
  const inside = (y: number) => Math.max(area.top, Math.min(area.bottom, y));
  return { left: b.left, right: b.right, top: inside(b.top), bottom: inside(b.bottom) };
};

/**
 * Moves the focus inside `root`. Without a focus it goes to `first`. Returns false when nothing changed.
 * A scrolling area is left only at its end, so that text without controls can be read, and the action bar below it
 * does not catch the focus before the last card. After the last control comes the first one.
 */
export function moveFocus(root: HTMLElement, dir: MoveDirection, first?: HTMLElement): boolean {
  const all = reachable(root);
  const focused = document.activeElement as HTMLElement;
  const at = all.indexOf(focused);
  let target = at < 0 ? first : undefined;
  if (at >= 0) {
    const scroller = scrollerOf(focused);
    if (scroller) {
      const near = all.filter((el) => scrollerOf(el) === scroller);
      target = near[nextControl(near.map((el) => el.getBoundingClientRect()), near.indexOf(focused), dir)];
    }
    target ??= dir === 'left' || dir === 'right' || !scroller ? all[nextControl(all.map(visibleBox), at, dir)] : undefined;
    if (!target && (dir === 'up' || dir === 'down')) {
      const area = scroller ?? (all.length === 1 ? root.querySelector<HTMLElement>('.sheet-body') : null);
      if (area) {
        const before = area.scrollTop;
        area.scrollTop += dir === 'down' ? SCROLL_STEP_PX : -SCROLL_STEP_PX;
        if (Math.abs(area.scrollTop - before) > 1) return true;
      }
      target = all[nextControl(all.map(visibleBox), at, dir)] ?? all[(at + (dir === 'down' ? 1 : -1) + all.length) % all.length];
    }
  }
  if (!target || target === focused) return false;
  target.focus({ preventScroll: true });
  target.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  return true;
}

/** Keys that a focused field needs for itself. */
export function fieldKeeps(el: Element | null, dir: MoveDirection): boolean {
  if (el instanceof HTMLTextAreaElement) return true;
  if (el instanceof HTMLSelectElement) return dir === 'left' || dir === 'right';
  if (!(el instanceof HTMLInputElement)) return false;
  if (el.type === 'number') return true;
  return !['file', 'color', 'checkbox'].includes(el.type) && (dir === 'left' || dir === 'right');
}
