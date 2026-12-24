const MAX_LABELS = 3;
const LINE_HEIGHT_PX = 26;

/**
 * Kinetic arcade VFX overlay: floating pickup/milestone/easter-egg text pops,
 * screen-edge speed lines during Dash/Turbo, and sewing buttons that rain down.
 */
export class VfxOverlay {
  private readonly popLayer: HTMLElement;
  private readonly speedLinesEl: HTMLElement;
  private readonly confettiLayer: HTMLElement;
  private nextLine = 0;

  constructor(popLayer: HTMLElement, speedLinesEl: HTMLElement, confettiLayer: HTMLElement) {
    this.popLayer = popLayer;
    this.speedLinesEl = speedLinesEl;
    this.confettiLayer = confettiLayer;
  }

  spawnFloatingText(
    text: string,
    variant: 'pickup' | 'powerup' | 'easter-egg' | 'milestone' | 'knockoff' = 'pickup',
  ): void {
    // Rapid pickups must not hide the ball: only the newest labels stay, each on its own line
    while (this.popLayer.childElementCount >= MAX_LABELS) {
      this.popLayer.firstElementChild?.remove();
    }
    const el = document.createElement('div');
    el.className = `vfx-pop vfx-pop-${variant}`;
    el.textContent = text;
    el.style.setProperty('--vfx-y', `${this.nextLine * LINE_HEIGHT_PX}px`);
    this.nextLine = (this.nextLine + 1) % MAX_LABELS;
    this.popLayer.appendChild(el);
    window.setTimeout(() => {
      el.remove();
    }, 980);
  }

  setSpeedLinesActive(active: boolean, golden = false): void {
    this.speedLinesEl.classList.toggle('active', active);
    this.speedLinesEl.classList.toggle('golden', golden);
  }

  spawnConfettiBurst(count = 26): void {
    const colors = ['#f4b32e', '#1f9e96', '#e8553d', '#fff4dc', '#7a4b8f', '#f58fb0'];
    for (let i = 0; i < count; i++) {
      const piece = document.createElement('span');
      piece.className = 'vfx-confetti';
      piece.style.left = `${(4 + Math.random() * 88).toFixed(1)}%`;
      piece.style.setProperty('--button', colors[i % colors.length]!);
      piece.style.setProperty('--size', `${(18 + Math.random() * 26).toFixed(0)}px`);
      piece.style.setProperty('--confetti-dx', `${((Math.random() - 0.5) * 180).toFixed(0)}px`);
      piece.style.setProperty('--confetti-rot', `${(Math.random() * 540 - 270).toFixed(0)}deg`);
      piece.style.animationDelay = `${(Math.random() * 0.5).toFixed(2)}s`;
      this.confettiLayer.appendChild(piece);
      window.setTimeout(() => {
        piece.remove();
      }, 2100);
    }
  }

  clear(): void {
    this.popLayer.replaceChildren();
    this.confettiLayer.replaceChildren();
    this.setSpeedLinesActive(false);
  }
}
