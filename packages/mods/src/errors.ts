import type { GateIssue } from '@jeffscottward/katamari-schema';

/** A refused install. `message` is one sentence for the player; `issues` name file and rule. */
export class PackError extends Error {
  readonly issues: readonly GateIssue[];
  /** npm names that must be installed first. */
  readonly needs: readonly string[];

  constructor(message: string, issues: readonly GateIssue[] = [], needs: readonly string[] = []) {
    super(message);
    this.name = 'PackError';
    this.issues = issues;
    this.needs = needs;
  }
}
