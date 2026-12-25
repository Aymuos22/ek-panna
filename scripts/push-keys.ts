// Makes this copy's own key pair for phone notifications, once, in .dev.vars (never in git). Nothing is sent anywhere.
import { appendFileSync, existsSync, readFileSync } from "node:fs";

const file = ".dev.vars", now = existsSync(file) ? readFileSync(file, "utf8") : "";
if (!/^VAPID_PRIVATE_KEY=/m.test(now)) {
  const pair = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
  const publicKey = Buffer.from(await crypto.subtle.exportKey("raw", pair.publicKey)).toString("base64url");
  const { d } = await crypto.subtle.exportKey("jwk", pair.privateKey);
  appendFileSync(file, `${now && !now.endsWith("\n") ? "\n" : ""}VAPID_PUBLIC_KEY=${publicKey}\nVAPID_PRIVATE_KEY=${d}\n`);
  console.log("Made keys for phone notifications in .dev.vars");
}
