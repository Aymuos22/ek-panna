export type StoredFile = { body: ReadableStream; contentType: string };

/** Where images, audio and manifests live. KV today; R2 needs a paid subscription checkout. */
export interface FileStore {
  put(key: string, data: Uint8Array | string | ReadableStream, contentType: string): Promise<void>;
  get(key: string): Promise<StoredFile | null>;
  exists(key: string): Promise<boolean>;
}

type Meta = { contentType: string };

export class KvFileStore implements FileStore {
  constructor(private kv: KVNamespace) {}
  async put(key: string, data: Uint8Array | string | ReadableStream, contentType: string) {
    await this.kv.put(key, data, { metadata: { contentType } satisfies Meta });
  }
  async get(key: string) {
    const { value, metadata } = await this.kv.getWithMetadata<Meta>(key, "stream");
    return value && { body: value, contentType: metadata?.contentType ?? "application/octet-stream" };
  }
  async exists(key: string) {
    const file = await this.get(key);
    await file?.body.cancel();
    return file !== null;
  }
}

export class MemoryFileStore implements FileStore {
  private files = new Map<string, { data: Uint8Array; contentType: string }>();
  async put(key: string, data: Uint8Array | string | ReadableStream, contentType: string) {
    const copy = new Uint8Array(await new Response(data as BodyInit).arrayBuffer());
    this.files.set(key, { data: copy, contentType });
  }
  async get(key: string) {
    const f = this.files.get(key);
    return f ? { body: new Response(f.data as BodyInit).body!, contentType: f.contentType } : null;
  }
  async exists(key: string) {
    return this.files.has(key);
  }
}
