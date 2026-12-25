export type Media = { data: Uint8Array; contentType: string };
export type LlmRequest = {
  task: "extract" | "bible" | "script" | "factcheck" | "cards" | "cardcheck";
  system: string; prompt: string; jsonSchema: object; maxTokens: number;
};
export type LlmResult = { text: string; inputTokens: number; outputTokens: number };
export type ImageRequest = { prompt: string; width: number; height: number };

export interface Llm { complete(request: LlmRequest): Promise<LlmResult> }
/** Modes that keep English words in Latin letters are left out. */
export type TranslateRequest = { text: string; from: string; to: string; speakerGender: "male" | "female"; mode: "classic-colloquial" | "formal" };

export interface Translator { translate(request: TranslateRequest): Promise<string> }
export interface Tts { speak(text: string, language: string, voice: string): Promise<Media & { durationMs: number }> }
export interface ImageGenerator { generate(request: ImageRequest): Promise<Media> }
/** A book's own text, already cleaned and checked. Free to read. */
export interface TextSource {
  pages(bookId: string): Promise<{ id: string; chars: number }[]>;
  text(bookId: string, pageId: string): Promise<string>;
}
export type Providers = { llm: Llm; translator: Translator; tts: Tts; images: ImageGenerator; source: TextSource };
