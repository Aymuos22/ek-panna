/** Retrying cannot help: bad source, ungrounded script, broken limits. */
export class Fatal extends Error {}

/** Out of quota. Resume at the given time, or after a person raises the limit if null. */
export class Paused extends Error {
  constructor(message: string, readonly resumeAt: string | null) { super(message); }
}
