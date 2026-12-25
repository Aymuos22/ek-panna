/** Retrying cannot help: bad source, ungrounded script, broken limits, no rights. */
export class Fatal extends Error {}

/** The typed text hasn't been checked against the book. scans: addresses of the book's own pages, if they are known. */
export class Unproofread extends Fatal {
  scans: string[];
  constructor(message: string, scans: string[]) { super(message); this.scans = scans; }
}

/** Out of quota. Resume at the given time, or after a person raises the limit if null. */
export class Paused extends Error {
  resumeAt: string | null;
  constructor(message: string, resumeAt: string | null) { super(message); this.resumeAt = resumeAt; }
}

/** Turned away before any work was done, so nothing was charged. Worth another try. */
export class NotCharged extends Error {}

/** This run has made as many outside calls as one run may. A new run carries on from the saved work. */
export class HandOver extends Paused {
  constructor() { super("Carries on in a new run", null); }
}

/** The provider answered, but the answer failed our checks. */
export class Rejected extends Error {}
