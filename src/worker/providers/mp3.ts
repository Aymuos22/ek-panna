import type { Media } from "./types.ts";

const V1_L3 = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320], V2_L3 = [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160];
const RATES = [44_100, 48_000, 32_000];

/** Every frame of an MP3: where it starts and ends, and how long it plays. Holds for any bitrate. */
function* frames(data: Uint8Array): Generator<{ at: number; end: number; seconds: number }> {
  // Skip an ID3 tag, whose size is stored seven bits to the byte.
  let at = data[0] === 0x49 && data[1] === 0x44 && data[2] === 0x33 ? 10 + ((data[6]! << 21) | (data[7]! << 14) | (data[8]! << 7) | data[9]!) : 0;
  while (at + 4 <= data.length) {
    const b = data[at + 1]!, c = data[at + 2]!, version = (b >> 3) & 3, layer = (b >> 1) & 3;
    const v1 = version === 3, rate = RATES[(c >> 2) & 3], kbps = (v1 ? V1_L3 : V2_L3)[c >> 4];
    if (data[at] !== 0xff || (b & 0xe0) !== 0xe0 || version === 1 || layer !== 1 || !rate || !kbps) { at++; continue; } // not a frame: look further
    const hz = v1 ? rate : version === 2 ? rate / 2 : rate / 4, samples = v1 ? 1_152 : 576;
    const end = at + Math.floor((samples / 8) * kbps * 1_000 / hz) + ((c >> 1) & 1);
    yield { at, end, seconds: samples / hz };
    at = end;
  }
}

export function mp3DurationMs(data: Uint8Array): number {
  let seconds = 0;
  for (const f of frames(data)) seconds += f.seconds;
  return Math.round(seconds * 1_000);
}

/** How long a recording plays. A WAV says so itself. */
export function audioMs({ data, contentType }: Media): number {
  if (!/wav/.test(contentType)) return mp3DurationMs(data);
  const v = new DataView(data.buffer, data.byteOffset, data.byteLength), name = (at: number) => String.fromCharCode(...data.subarray(at, at + 4));
  if (data.length < 44 || name(0) !== "RIFF") return 0;
  for (let at = 12, rate = 0; at + 8 <= data.length; at += 8 + v.getUint32(at + 4, true) + (v.getUint32(at + 4, true) & 1)) {
    if (name(at) === "fmt ") rate = v.getUint32(at + 16, true);
    if (name(at) === "data") return rate ? Math.round((Math.min(v.getUint32(at + 4, true), data.length - at - 8) / rate) * 1_000) : 0;
  }
  return 0;
}

/** Parts made by cutAudio from recordings of the same kind, one after the other. */
export function joinAudio(parts: Media[]): Media {
  const wav = parts[0]!.contentType === "audio/wav", bodies = parts.map((p, i) => (wav && i ? p.data.subarray(44) : p.data));
  const data = new Uint8Array(bodies.reduce((n, b) => n + b.length, 0));
  let at = 0;
  for (const b of bodies) { data.set(b, at); at += b.length; }
  if (wav) { const v = new DataView(data.buffer); v.setUint32(4, data.length - 8, true); v.setUint32(40, data.length - 44, true); }
  return { data, contentType: parts[0]!.contentType };
}

/** The part of a recording between two times, as a file that plays by itself. */
export function cutAudio({ data, contentType }: Media, fromMs: number, toMs: number): Media {
  if (contentType === "audio/wav") { // ours, from the sample version: a 44-byte header, then samples
    const v = new DataView(data.buffer, data.byteOffset), perMs = v.getUint32(28, true) / 1_000, step = v.getUint16(32, true);
    const at = (ms: number) => Math.min(data.length, 44 + Math.round((ms * perMs) / step) * step), body = data.subarray(at(fromMs), at(toMs));
    const out = new Uint8Array(44 + body.length), o = new DataView(out.buffer);
    out.set(data.subarray(0, 44)); out.set(body, 44);
    o.setUint32(4, 36 + body.length, true); o.setUint32(40, body.length, true);
    return { data: out, contentType };
  }
  let ms = 0, start = -1, end = 0;
  for (const f of frames(data)) {
    if (ms >= toMs) break;
    if (ms >= fromMs) { if (start < 0) start = f.at; end = Math.min(f.end, data.length); }
    ms += f.seconds * 1_000;
  }
  return { data: data.slice(Math.max(0, start), end), contentType };
}
