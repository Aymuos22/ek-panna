export type Media = { data: Uint8Array; contentType: string };
export type LlmRequest = {
  task: "extract" | "bible" | "script" | "factcheck";
  system: string; prompt: string; jsonSchema: object; maxTokens: number;
};
export type LlmResult = { text: string; inputTokens: number; outputTokens: number };
export type ImageRequest = { prompt: string; width: number; height: number };

export interface Llm { complete(request: LlmRequest): Promise<LlmResult> }
export interface Translator { translate(text: string, from: string, to: string): Promise<string> }
export interface Tts { speak(text: string, language: string, voice: string): Promise<Media & { durationMs: number }> }
export interface ImageGenerator { generate(request: ImageRequest): Promise<Media> }
/** Where a book's own text comes from. Free to read. */
export interface TextSource {
  pages(bookId: string): Promise<{ id: string; chars: number }[]>;
  html(bookId: string, pageId: string): Promise<string>;
}
export type Providers = { llm: Llm; translator: Translator; tts: Tts; images: ImageGenerator; source: TextSource };
