/** Retrying cannot help: bad source, ungrounded script, broken limits, no rights. */
export class Fatal extends Error {}

/** Out of quota. Resume at the given time, or after a person raises the limit if null. */
export class Paused extends Error {
  resumeAt: string | null;
  constructor(message: string, resumeAt: string | null) { super(message); this.resumeAt = resumeAt; }
}

/** The provider answered, but the answer failed our checks. */
export class Rejected extends Error {}
