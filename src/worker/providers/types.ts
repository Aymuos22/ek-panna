export type Media = { data: Uint8Array; contentType: string };
export type LlmRequest = {
  task: "extract" | "bible" | "plan" | "scene" | "teaser" | "cards" | "cardcheck" | "compare" | "chat profile" | "chat summary";
  system: string; prompt: string; /** Without one, the answer is plain text. */ jsonSchema?: object; maxTokens: number;
  /** Part of the cache key only. A new number asks afresh. */
  variant?: number;
};
export type LlmResult = { text: string; inputTokens: number; outputTokens: number; /** False if the answer was cut off. It is still paid for. */ finished?: boolean };
export type ImageRequest = { prompt: string; width: number; height: number; seed?: number; /** At most 4, each under 512 by 512. id stands for the bytes in the cache key. */ references?: (Media & { id: string })[] };

export interface Llm { complete(request: LlmRequest): Promise<LlmResult> }
/** Modes that keep English words in Latin letters are left out. */
export type TranslateRequest = { text: string; from: string; to: string; speakerGender: "male" | "female"; mode: "classic-colloquial" | "formal" };

export interface Translator { translate(request: TranslateRequest): Promise<string> }
export interface Tts { speak(text: string, language: string, voice: string): Promise<Media & { durationMs: number }> }
export interface ImageGenerator { generate(request: ImageRequest): Promise<Media> }
/** One word of a recording, in milliseconds from its start. */
export type Word = { text: string; startMs: number; endMs: number };
/** sample: what is read out, and from where. Only the sample version looks at it; the real one listens. */
export type ListenRequest = { audio: Media; language: string; sample: { text: string; fromMs: number } };
/** Hears a recording of up to 30 seconds. */
export interface Listener { listen(request: ListenRequest): Promise<Word[]> }
/** Answers yes-or-no questions about a text. The answers are how likely "yes" is, from 0 to 1. */
export type DecideRequest = { state: Record<string, string>; questions: Record<string, string | Record<string, string>> };
export interface Decider { decide(request: DecideRequest): Promise<{ yes: Record<string, number>; inputTokens: number }> }
/** Reads pictures of printed pages. It works in the background: start, then ask until it is done. */
export interface PageReader {
  start(pages: Media[], language: string, /** The same id never starts a second job. */ id: string): Promise<string>;
  /** The text of each page. null: not done yet. */
  result(job: string): Promise<string[] | null>;
}
/** sample: the text of the recording's scenes. Only the sample version looks at it. */
export type DubRequest = { audio: Media; from: string; to: string; gender: "male" | "female"; name: string; sample: string[] };
/** Speaks a recording again in another language, always in a preset voice and never a cloned one. It works in the background. */
export interface Dubber {
  start(request: DubRequest): Promise<string>;
  /** null: not done yet. */
  result(job: string, language: string): Promise<{ audio: Media; srt: string } | null>;
}
/** Everything the planner may know: chapters by number, each with a few events from the ingested text. */
export type PlanRequest = { title: string; author: string; language: string; days: number; chapters: { chapter: number; length: number; events: { id: string; text: string }[] }[] };
/** An agent that divides a book over a number of days. It works in the background: start, then ask until it is done. Its answer is unchecked. */
export interface Planner {
  start(request: PlanRequest): Promise<string>;
  /** null: not done yet. */
  result(job: string): Promise<unknown>;
}
/** Turns up to 30 seconds of speech, in any of our languages, into text a person can send. seconds: how much of it is paid for. */
export interface Dictation { write(audio: Media): Promise<{ text: string; seconds: number }> }
/** Opens a call with the voice agent. null: a sample call, which the app acts out by itself. */
export interface Talker { open(): Promise<{ url: string; reference: string } | null> }
/** Turns texts into directions, so that texts with a like meaning point the same way, whatever their language. Every one has length 1. */
export interface Embedder { embed(texts: string[], as: "passage" | "question"): Promise<{ vectors: Float32Array[]; inputTokens: number }> }
export type ChatRequest = { system: string; messages: { role: "user" | "assistant"; content: string }[]; maxTokens: number };
/** Pieces of an answer as they are written, and at the end what is paid for. */
export type ChatPiece = { text: string } | { inputTokens: number; outputTokens: number };
/** The promise fails if the answer never begins. */
export interface Chatter { reply(request: ChatRequest): Promise<AsyncIterable<ChatPiece>> }
/** A book's own text, already cleaned and checked. Free to read. */
export interface TextSource {
  pages(bookId: string): Promise<{ id: string; chars: number }[]>;
  /** Throws Unproofread, with the scanned pages, if nobody has checked the typed text yet. */
  text(bookId: string, pageId: string): Promise<string>;
  /** One stored file of an author's essays or letters, counting from 1. See catalog/author-works.json. */
  work(authorId: string, file: number): Promise<string>;
  /** The picture of one scanned page. */
  scan(url: string): Promise<Media>;
}
export type Providers = { llm: Llm; /** Another company's model, for a second opinion. */ second: Llm; listener: Listener; decider: Decider; reader: PageReader; planner: Planner; dubber: Dubber; dictation: Dictation; embedder: Embedder; chatter: Chatter; talker: Talker; translator: Translator; tts: Tts; images: ImageGenerator; source: TextSource };
