import { toBase64Url } from "./base64.ts";

export const PASSWORD_MIN = 10, PASSWORD_MAX = 128;
/** The form of an email address that identifies an account. null: not an address. */
export function loginOf(email: unknown): string | null {
  if (typeof email !== "string") return null;
  const login = email.trim().normalize("NFKC").toLowerCase();
  return login.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(login) ? login : null;
}

/** Runs in the browser, so the password never leaves the device, and the slow part doesn't use the server's 10 ms.
 * Someone who stole the database would have to do all these rounds for every guess.
 * Changing the salt or the rounds would lock out every existing password. */
export async function passwordKey(login: string, password: string, rounds = 600_000): Promise<string> {
  const text = new TextEncoder(), from = await crypto.subtle.importKey("raw", text.encode(password.normalize("NFKC")), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: text.encode(`ek-panna:v1:${login}`), iterations: rounds }, from, 256);
  return toBase64Url(new Uint8Array(bits));
}
export const isKey = (key: unknown): key is string => typeof key === "string" && /^[\w-]{43}$/.test(key);
