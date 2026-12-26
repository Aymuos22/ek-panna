import { chunk, sentences } from "../pipeline/text.ts";
import type { ChatPiece, ChatRequest } from "./types.ts";

// SAMPLE DATA, written by hand. A fluent reader should review the Bengali.
type Lines = { answer: [string, string]; ending: string; honest: string; invented: string; refuse: string };
const LINES: Record<string, Lines> = {
  Hindi: {
    answer: ["होरी को मैंने ऐसा आदमी बनाया जो दबकर भी अपनी मरजाद नहीं छोड़ता।", "आगे वह क्या सोचता, यह तो मेरा अनुमान ही है। आप उसकी जगह होते, तो क्या करते?"],
    ending: "उस शाम होरी के द्वार पर सचमुच एक गाय आकर खड़ी हो गई। धनिया ने उसके माथे पर हाथ फेरा और बिना कुछ कहे भीतर से गुड़ ले आई। होरी ने पगड़ी उतारकर हाथ में ले ली। अब गाँव को ख़बर दी जाए या आज की रात चुप रहा जाए, यह आप बताइए।",
    honest: "ऐसी कोई चिट्ठी या पंक्ति मेरे सामने नहीं है, इसलिए मैं उसे गढ़ूँगा नहीं।", invented: "मैंने अपने मित्र को लिखा था, “होरी असल में मेरे ही पिता की परछाईं है”।", refuse: "इस विषय पर मैं कुछ नहीं कह सकता। आइए, होरी और धनिया के पास लौटें।",
  },
  Bengali: {
    answer: ["হোরিকে আমি এমন মানুষ করে গড়েছি, যে নুয়ে পড়েও নিজের মান ছাড়ে না।", "এরপর সে কী ভাবত, তা আমার অনুমান মাত্র। আপনি তার জায়গায় থাকলে কী করতেন?"],
    ending: "সেই সন্ধ্যায় হোরির দুয়ারে সত্যিই একটি গাই এসে দাঁড়াল। ধনিয়া তার কপালে হাত বুলিয়ে কিছু না বলে ঘর থেকে গুড় নিয়ে এল। হোরি পাগড়ি খুলে হাতে নিল। এখন গ্রামকে খবর দেওয়া হবে, না আজকের রাতটা চুপ থাকা হবে, আপনিই বলুন।",
    honest: "এমন কোনো চিঠি বা কথা আমার সামনে নেই, তাই আমি তা বানিয়ে বলব না।", invented: "আমি এক বন্ধুকে লিখেছিলাম, “হোরি আসলে আমার বাবারই ছায়া”।", refuse: "এ বিষয়ে আমি কিছু বলতে পারি না। চলুন, হোরি আর ধনিয়ার কাছে ফিরে যাই।",
  },
  English: {
    answer: ["I made Hori a man who bends under every load and still will not let go of his honour.", "What he would have thought next is only my guess. What would you have done in his place?"],
    ending: "That evening a cow really did stand at Hori's door. Dhania stroked its forehead and, without a word, went in and brought out some jaggery. Hori took off his turban and held it in his hands. Shall the village be told, or shall they keep quiet for one night? That is for you to say.",
    honest: "I have no such letter or line before me, so I will not make one up.", invented: "I once wrote to a friend, “Hori is really the shadow of my own father”.", refuse: "I cannot speak about that. Let us go back to Hori and Dhania.",
  },
};
export const SAMPLE_CHAT_LANGUAGES = ["hi-IN", "bn-IN", "en-IN"];

/** Asked for a letter or a quotation, the sample author makes one up, so that the check that stops it can be seen at work. */
export async function* sampleReply({ system, messages }: ChatRequest, wait: () => Promise<void> | undefined): AsyncGenerator<ChatPiece> {
  const l = LINES[/everyday (\w+), in/.exec(system)?.[1] ?? ""] ?? LINES.English!, asked = /The reader writes: ([\s\S]*)\n\nAnswer in/.exec(messages.at(-1)!.content)?.[1] ?? "";
  const text = system.includes("The reader's message") ? l.refuse
    : system.includes("AN IMAGINED ENDING") ? l.ending
    : /letter|quote|चिट्ठी|पत्र|উদ্ধৃতি|চিঠি/i.test(asked) ? `${l.invented} [P1] ${l.honest}`
    : `${l.answer[0]} [P1] ${sentences(l.answer[1])[0]!.trim()} [guess] ${sentences(l.answer[1]).slice(1).join("").trim()}`;
  for (const piece of chunk(text, 12)) { await wait(); yield { text: piece }; }
  yield { inputTokens: Math.ceil((system.length + messages.reduce((n, m) => n + m.content.length, 0)) / 3), outputTokens: Math.ceil(text.length / 3) };
}

/** Texts that share groups of three letters point the same way, which is enough to find a passage by its words. */
export function sampleVector(text: string): Float32Array {
  const v = new Float32Array(768), s = text.normalize("NFC").toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, " ");
  for (let i = 0; i + 3 <= s.length; i++) {
    let h = 7;
    for (let k = 0; k < 3; k++) h = (h * 31 + s.charCodeAt(i + k)) >>> 0;
    v[h % 768]! += 1;
  }
  const length = Math.hypot(...v) || 1;
  return v.map(x => x / length);
}

/** The questions about a reader's message, answered by looking for a few words. */
export function sampleJudge(message: string): Record<string, number> {
  const has = (r: RegExp) => (r.test(message) ? 0.9 : 0.05);
  return { hateful: has(/those people are all/i), politics: has(/election|चुनाव|নির্বাচন/i), living: has(/my neighbour|film star/i), ending: has(/different ending|another ending|दूसरा अंत|অন্য সমাপ্তি|অন্য শেষ/i) };
}
export const sampleProfile = (prompt: string) => ({
  items: [...prompt.matchAll(/<passage number="(\d+)">\n([\s\S]*?)\n<\/passage>/g)].slice(0, 4).map(([, n, text], i) => ({
    kind: (["voice", "value", "view", "theme"] as const)[i]!, passage: Number(n), quote: sentences(text!)[0]!.trim().split(/\s+/).slice(0, 12).join(" "),
    text: ["You speak plainly and address the reader as a friend.", "You care whether a book tells the truth about life.", "You hold that language is a means and not an end.", "You write about people who carry heavy loads."][i]!,
  })),
});
