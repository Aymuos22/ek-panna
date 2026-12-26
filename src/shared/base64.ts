export const toBase64Url = (b: Uint8Array) => btoa(String.fromCharCode(...b)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
/** For longer data: String.fromCharCode takes only so many at once. */
export function encodeBase64(b: Uint8Array): string {
  let s = "";
  for (let i = 0; i < b.length; i += 8_192) s += String.fromCharCode(...b.subarray(i, i + 8_192));
  return btoa(s);
}
export const decodeBase64 = (s: string) => Uint8Array.from(atob(s), c => c.charCodeAt(0));
