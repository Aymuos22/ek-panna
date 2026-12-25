const V1_L3 = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320], V2_L3 = [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160];
const RATES = [44_100, 48_000, 32_000];

/** Playing time of an MP3, counted frame by frame, so it holds for any bitrate. */
export function mp3DurationMs(data: Uint8Array): number {
  // Skip an ID3 tag, whose size is stored seven bits to the byte.
  let at = data[0] === 0x49 && data[1] === 0x44 && data[2] === 0x33 ? 10 + ((data[6]! << 21) | (data[7]! << 14) | (data[8]! << 7) | data[9]!) : 0;
  let seconds = 0;
  while (at + 4 <= data.length) {
    const b = data[at + 1]!, c = data[at + 2]!, version = (b >> 3) & 3, layer = (b >> 1) & 3;
    const v1 = version === 3, rate = RATES[(c >> 2) & 3], kbps = (v1 ? V1_L3 : V2_L3)[c >> 4];
    if (data[at] !== 0xff || (b & 0xe0) !== 0xe0 || version === 1 || layer !== 1 || !rate || !kbps) { at++; continue; } // not a frame: look further
    const hz = v1 ? rate : version === 2 ? rate / 2 : rate / 4, samples = v1 ? 1_152 : 576;
    seconds += samples / hz;
    at += Math.floor((samples / 8) * kbps * 1_000 / hz) + ((c >> 1) & 1);
  }
  return Math.round(seconds * 1_000);
}
