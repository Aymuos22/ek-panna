import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { type FileStore, KvFileStore, MemoryFileStore } from "../src/worker/storage.ts";

describe.each<[string, () => FileStore]>([
  ["KV", () => new KvFileStore(env.FILES)],
  ["memory", () => new MemoryFileStore()],
])("%s storage", (_name, make) => {
  it("round-trips bytes, text and streams with their content type", async () => {
    const store = make();
    const bytes = new Uint8Array([0, 255, 7]);
    await store.put("bytes", bytes, "image/png");
    await store.put("text", "एक पन्ना", "text/plain");
    await store.put("stream", new Response("abc").body!, "audio/mpeg");
    const png = await store.get("bytes");
    expect(png?.contentType).toBe("image/png");
    expect(new Uint8Array(await new Response(png!.body).arrayBuffer())).toEqual(bytes);
    expect(await new Response((await store.get("text"))!.body).text()).toBe("एक पन्ना");
    expect(await new Response((await store.get("stream"))!.body).text()).toBe("abc");
  });
  it("handles missing files", async () => {
    const store = make();
    expect(await store.get("missing")).toBeNull();
    expect(await store.exists("missing")).toBe(false);
    await store.put("there", "x", "text/plain");
    expect(await store.exists("there")).toBe(true);
  });
});
