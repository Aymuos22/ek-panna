export type StoredFile = { body: ReadableStream; contentType: string };

/** Where images, audio and manifests live: R2, whose free allowance is 10 GB. */
export interface FileStore {
  put(key: string, data: Uint8Array | string | ReadableStream, contentType: string): Promise<void>;
  get(key: string): Promise<StoredFile | null>;
  exists(key: string): Promise<boolean>;
  delete(keys: string[]): Promise<void>;
}

export class R2FileStore implements FileStore {
  constructor(private bucket: R2Bucket) {}
  async put(key: string, data: Uint8Array | string | ReadableStream, contentType: string) {
    // R2 has to know the size first, which a stream doesn't say.
    const body = data instanceof ReadableStream ? await new Response(data).arrayBuffer() : data;
    await this.bucket.put(key, body, { httpMetadata: { contentType } });
  }
  async get(key: string) {
    const file = await this.bucket.get(key);
    return file && { body: file.body, contentType: file.httpMetadata?.contentType ?? "application/octet-stream" };
  }
  async exists(key: string) {
    return (await this.bucket.head(key)) !== null;
  }
  async delete(keys: string[]) {
    for (let i = 0; i < keys.length; i += 1_000) await this.bucket.delete(keys.slice(i, i + 1_000));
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
  async delete(keys: string[]) {
    for (const k of keys) this.files.delete(k);
  }
}
