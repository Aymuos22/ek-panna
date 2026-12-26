const SIZE = 768;

/** Vectors as whole numbers from -127 to 127, one after the other: a quarter of the size, and the order of the results hardly changes. */
export function pack(vectors: Float32Array[]): Uint8Array {
  const out = new Int8Array(vectors.length * SIZE);
  vectors.forEach((v, i) => {
    let most = 0;
    for (const x of v) most = Math.max(most, Math.abs(x));
    for (let k = 0; k < SIZE; k++) out[i * SIZE + k] = Math.round((v[k]! / (most || 1)) * 127);
  });
  return new Uint8Array(out.buffer);
}

/** The places of the passages closest to the question, best first.
 * targets: behind the vectors of the passages come those of short lines that say what happens, each with the place of its passage.
 * A novel tells an event over a page or two, so such a passage brings the next one along. The two ways of finding take turns. */
export function closest(packed: ArrayBuffer, question: Float32Array, count: number, targets: number[] = []): number[] {
  const all = new Int8Array(packed), n = Math.floor(all.length / SIZE), scores = new Float64Array(n), passages = n - targets.length;
  for (let i = 0; i < n; i++) {
    let dot = 0, length = 0;
    for (let k = 0, at = i * SIZE; k < SIZE; k++, at++) { const x = all[at]!; dot += x * question[k]!; length += x * x; }
    scores[i] = length ? dot / Math.sqrt(length) : -1;
  }
  const best = (from: number, to: number) => Array.from({ length: to - from }, (_, i) => from + i).sort((a, b) => scores[b]! - scores[a]!).slice(0, count * 2);
  const byText = best(0, passages), byEvent = [...new Set(best(passages, n).flatMap(i => { const at = targets[i - passages]!; return [at, at + 1]; }).filter(i => i < passages))], found = new Set<number>();
  for (let i = 0; i < count; i++) for (const at of [byEvent[i], byText[i]]) if (at !== undefined) found.add(at);
  return [...found].slice(0, count);
}
