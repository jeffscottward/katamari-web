export function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

type Child = Node | string | null | undefined | false;
type Props = Record<string, string | number | boolean | ((ev: Event) => void) | undefined>;

/**
 * Builds an element. Text always becomes text nodes, never HTML, so names from content packs are safe.
 * `on...` props are event listeners, `value`, `checked` and `disabled` are set as properties, the rest as attributes.
 */
export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Props = {},
  ...children: Child[]
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  el.append(...children.filter((c): c is Node | string => Boolean(c)));
  for (const [key, value] of Object.entries(props)) {
    if (value === undefined || value === false) continue;
    if (typeof value === 'function') el.addEventListener(key.slice(2).toLowerCase(), value);
    else if (key === 'value' || key === 'checked' || key === 'disabled') Object.assign(el, { [key]: value });
    else el.setAttribute(key, String(value));
  }
  return el;
}

/** One of the drawings at the top of index.html. */
export function icon(name: string): SVGSVGElement {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('class', 'icon');
  svg.setAttribute('aria-hidden', 'true');
  const use = document.createElementNS('http://www.w3.org/2000/svg', 'use');
  use.setAttribute('href', `#i-${name}`);
  svg.append(use);
  return svg;
}

/** Changes the drawing of an icon button and the name that says what it does. */
export function setIcon(button: HTMLElement, name: string, label: string): void {
  button.querySelector('use')?.setAttribute('href', `#i-${name}`);
  button.setAttribute('aria-label', label);
  button.title = label;
}

/** The round button that leaves a screen. */
export function backButton(testid: string, onclick: () => void): HTMLButtonElement {
  return h('button', { type: 'button', class: 'round-btn', 'aria-label': 'Back', title: 'Back', 'data-testid': testid, onclick }, icon('back'));
}

/** The control under a mouse button or finger. Drawing its screen again now would lose the click. */
let held: Node | null = null;
const waiting = new Map<HTMLElement, () => void>();
const release = () => {
  if (!held && waiting.size === 0) return;
  // The click comes right after the release, so wait until it is over.
  setTimeout(() => {
    held = null;
    const jobs = [...waiting];
    waiting.clear();
    for (const [root, redraw] of jobs) keepFocus(root, redraw);
  }, 0);
};
// A tap sends the mouse events late, together with the click, so both kinds count.
for (const type of ['pointerdown', 'mousedown']) {
  window.addEventListener(type, (e) => (held = e.target as Node), true);
}
for (const type of ['pointerup', 'pointercancel', 'mouseup']) window.addEventListener(type, release, true);
window.addEventListener('pointermove', (e) => e.buttons === 0 && release(), true);

/**
 * Redraws part of a screen and puts the focus back on the same control, so keyboard and gamepad keep their place.
 * Leaving a field by pressing a button waits with the redraw until the click is over.
 * When controls of the same kind came or went (one of several Delete buttons), it guesses nothing.
 */
export function keepFocus(root: HTMLElement, redraw: () => void): void {
  if (held && root.contains(held)) {
    waiting.set(root, redraw);
    return;
  }
  const before = document.activeElement;
  if (!(before instanceof HTMLElement) || before === root || !root.contains(before)) return redraw();
  const key = (el: HTMLElement) => el.dataset.testid ?? `${el.tagName}|${el.getAttribute('aria-label') ?? el.textContent}`;
  const wanted = key(before);
  const alike = () => [...root.querySelectorAll<HTMLElement>('button, a, input, select')].filter((el) => key(el) === wanted);
  const old = alike();
  redraw();
  const now = alike();
  if (!before.isConnected && now.length === old.length) now[old.indexOf(before)]?.focus({ preventScroll: true });
}

export function saveFile(name: string, data: Uint8Array | string, type: string): void {
  const url = URL.createObjectURL(new Blob([data as BlobPart], { type }));
  const a = h('a', { href: url, download: name });
  document.body.append(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
