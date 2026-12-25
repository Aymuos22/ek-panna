export type Media = { data: Uint8Array; contentType: string };
export type LlmRequest = { system: string; prompt: string; jsonSchema?: object; maxTokens: number };
export type LlmResult = { text: string; inputTokens: number; outputTokens: number };

export interface Llm {
  complete(request: LlmRequest): Promise<LlmResult>;
}
export interface Translator {
  translate(text: string, from: string, to: string): Promise<string>;
}
export interface Tts {
  speak(text: string, language: string, voice: string): Promise<Media>;
}
export interface ImageGenerator {
  generate(request: { prompt: string; width: number; height: number; references?: Uint8Array[] }): Promise<Media>;
}
export type Providers = { llm: Llm; translator: Translator; tts: Tts; images: ImageGenerator };
