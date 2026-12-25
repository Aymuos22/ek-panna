import type { Providers } from "./types.ts";

/** Silent WAV whose length roughly matches speech, so players and timings can be tested. */
function silence(seconds: number): Uint8Array {
  const rate = 8000, size = Math.round(seconds * rate);
  const out = new Uint8Array(44 + size).fill(128); // 128 is silence in 8-bit PCM
  const v = new DataView(out.buffer);
  const text = (at: number, s: string) => { for (let i = 0; i < s.length; i++) out[at + i] = s.charCodeAt(i); };
  text(0, "RIFF"); v.setUint32(4, 36 + size, true); text(8, "WAVEfmt ");
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, rate, true); v.setUint32(28, rate, true); v.setUint16(32, 1, true); v.setUint16(34, 8, true);
  text(36, "data"); v.setUint32(40, size, true);
  return out;
}

const escape = (s: string) => s.replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`);

/** Deterministic, offline and free. */
export function mockProviders(): Providers {
  return {
    llm: {
      async complete({ prompt, jsonSchema }) {
        const text = jsonSchema ? "{}" : `[mock] ${prompt.slice(0, 80)}`;
        return { text, inputTokens: Math.ceil(prompt.length / 3), outputTokens: Math.ceil(text.length / 3) };
      },
    },
    translator: { translate: async (text, from, to) => (from === to ? text : `[${to}] ${text}`) },
    tts: { speak: async text => ({ data: silence(Math.max(1, text.length / 15)), contentType: "audio/wav" }) },
    images: {
      async generate({ prompt, width, height }) {
        const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect width="100%" height="100%" fill="#d9c7a3"/><text x="24" y="48" font-size="24">${escape(prompt.slice(0, 60))}</text></svg>`;
        return { data: new TextEncoder().encode(svg), contentType: "image/svg+xml" };
      },
    },
  };
}
