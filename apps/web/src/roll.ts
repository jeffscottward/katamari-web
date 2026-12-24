const CLOTH_MS = 420;

/**
 * The change from a menu to play: the quilt ball rolls over the screen and pulls a cloth behind it, which shows the
 * level until it has loaded.
 */
export class Roll {
  constructor(
    private readonly root: HTMLElement,
    private readonly title: HTMLElement,
    private readonly line: HTMLElement,
  ) {}

  /** Resolves when the screen is covered. */
  cover(title: string, line: string): Promise<void> {
    this.title.textContent = title;
    this.line.textContent = line;
    return this.play('in');
  }

  /** Resolves when the cloth has left. */
  async reveal(): Promise<void> {
    await this.play('out');
    delete this.root.dataset.roll;
  }

  private play(way: 'in' | 'out'): Promise<void> {
    this.root.dataset.roll = way;
    // A timer, not `animationend`: a tab in the background draws nothing and would wait for ever.
    const isStill = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    return new Promise((done) => setTimeout(done, isStill ? 0 : CLOTH_MS));
  }
}
