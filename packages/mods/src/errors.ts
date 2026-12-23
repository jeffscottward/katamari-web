import type { GateIssue } from '@jeffscottward/katamari-schema';

/** A refused pack. `message` is one sentence for the player; `issues` name file and rule. */
export class PackError extends Error {
  readonly issues: readonly GateIssue[];

  constructor(message: string, issues: readonly GateIssue[] = []) {
    super(message);
    this.name = 'PackError';
    this.issues = issues;
  }
}
