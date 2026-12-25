/** Web Push: payload encryption (RFC 8291) and sender identification (RFC 8292), with Web Crypto only. */
export type Subscription = { endpoint: string; p256dh: string; auth: string };
export type PushKeys = { publicKey: string; privateKey: string; subject: string };

const encoder = new TextEncoder();
export const toBase64Url = (b: Uint8Array) => btoa(String.fromCharCode(...b)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
export const fromBase64Url = (s: string) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), c => c.charCodeAt(0));
const join = (...parts: Uint8Array[]) => { const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let at = 0; for (const p of parts) { out.set(p, at); at += p.length; } return out; };

/** Only the browsers' own push services, so a made-up subscription can't point our server at another address. */
export function isPushService(endpoint: string): boolean {
  try {
    const { protocol, hostname, port, username } = new URL(endpoint);
    return protocol === "https:" && !port && !username
      && (hostname === "fcm.googleapis.com" || hostname === "updates.push.services.mozilla.com" || hostname.endsWith(".push.apple.com") || hostname.endsWith(".notify.windows.com"));
  } catch { return false; }
}
const curve = { name: "ECDH", namedCurve: "P-256" };
const jwk = (publicKey: Uint8Array, d: string): JsonWebKey => ({ kty: "EC", crv: "P-256", x: toBase64Url(publicKey.slice(1, 33)), y: toBase64Url(publicKey.slice(33)), d });

async function hkdf(salt: Uint8Array, secret: Uint8Array, info: Uint8Array, length: number) {
  const key = await crypto.subtle.importKey("raw", secret as BufferSource, "HKDF", false, ["deriveBits"]);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt: salt as BufferSource, info: info as BufferSource }, key, length * 8));
}

/** fixed is for the published test values; real messages always use a fresh key and salt. */
export async function encrypt(message: string, to: Subscription, fixed?: { salt: Uint8Array; publicKey: Uint8Array; privateKey: string }): Promise<Uint8Array> {
  const theirs = fromBase64Url(to.p256dh), salt = fixed?.salt ?? crypto.getRandomValues(new Uint8Array(16));
  let ours: Uint8Array, secret: CryptoKey;
  if (fixed) {
    ours = fixed.publicKey;
    secret = await crypto.subtle.importKey("jwk", jwk(ours, fixed.privateKey), curve, false, ["deriveBits"]);
  } else {
    const pair = (await crypto.subtle.generateKey(curve, true, ["deriveBits"])) as CryptoKeyPair;
    ours = new Uint8Array((await crypto.subtle.exportKey("raw", pair.publicKey)) as ArrayBuffer);
    secret = pair.privateKey;
  }
  const peer = await crypto.subtle.importKey("raw", theirs as BufferSource, curve, false, []);
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: peer } as never, secret, 256));
  const input = await hkdf(fromBase64Url(to.auth), shared, join(encoder.encode("WebPush: info\0"), theirs, ours), 32);
  const key = await crypto.subtle.importKey("raw", (await hkdf(salt, input, encoder.encode("Content-Encoding: aes128gcm\0"), 16)) as BufferSource, "AES-GCM", false, ["encrypt"]);
  const iv = await hkdf(salt, input, encoder.encode("Content-Encoding: nonce\0"), 12);
  const body = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: iv as BufferSource }, key, join(encoder.encode(message), new Uint8Array([2])) as BufferSource));
  return join(salt, new Uint8Array([0, 0, 16, 0, ours.length]), ours, body);
}

export async function authorization(endpoint: string, keys: PushKeys, now = Date.now()): Promise<string> {
  const part = (x: object) => toBase64Url(encoder.encode(JSON.stringify(x)));
  const unsigned = `${part({ typ: "JWT", alg: "ES256" })}.${part({ aud: new URL(endpoint).origin, exp: Math.floor(now / 1000) + 12 * 3600, sub: keys.subject })}`;
  const algorithm = { name: "ECDSA", namedCurve: "P-256" };
  const key = await crypto.subtle.importKey("jwk", jwk(fromBase64Url(keys.publicKey), keys.privateKey), algorithm, false, ["sign"]);
  const signature = new Uint8Array(await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, encoder.encode(unsigned)));
  return `vapid t=${unsigned}.${toBase64Url(signature)}, k=${keys.publicKey}`;
}

/** gone: the browser no longer wants messages, so forget the subscription. */
export async function push(to: Subscription, message: string, keys: PushKeys): Promise<"sent" | "gone" | "failed"> {
  if (!isPushService(to.endpoint)) return "gone";
  const r = await fetch(to.endpoint, {
    method: "POST", body: (await encrypt(message, to)) as BodyInit, redirect: "manual", signal: AbortSignal.timeout(10_000),
    headers: { authorization: await authorization(to.endpoint, keys), "content-encoding": "aes128gcm", "content-type": "application/octet-stream", ttl: "86400", urgency: "normal" },
  }).catch(() => null);
  return r?.ok ? "sent" : r?.status === 404 || r?.status === 410 ? "gone" : "failed";
}
