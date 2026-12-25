// SAMPLE DATA, translated by hand from the Hindi sample in godaan.ts. A fluent reader should review the Bengali.
import { Fatal } from "../pipeline/errors.ts";
import { cards, script } from "./godaan.ts";

type Text = { title: string; narration: string };
/** Question, answer, reasoning, and the line from the book. */
type Card = [string, string, string, string];
type Translation = { title: string; scenes: Text[]; teaser: Text[]; cards: Card[] };

const TRANSLATIONS: Record<string, Translation> = {
  "en-IN": {
    title: "Godaan: Chapter One",
    scenes: [
      { title: "Getting ready", narration: "Namaskar. Let me tell you the story of Hori. Hori is a farmer with five bighas of land. He has fed and watered his bullocks, and now he asks his wife Dhania for his stick. He must go and see the landlord, and he is afraid of being late." },
      { title: "Fear of the landlord", narration: "Dhania tells him to eat something first. But Hori will not wait. He believes that these visits to the landlord are what have kept him safe so far. Who in the village has not faced eviction? Who has not had his goods seized?" },
      { title: "Dhania at the door", narration: "They joke about growing old, and Hori lets slip that he will never live to see sixty. Then he sets off. Dhania stands at the door and watches him for a long time." },
      { title: "Longing for a cow", narration: "Sugarcane sways on both sides of the path. For years Hori has had one wish, to see a cow tied at his own door. To set eyes on her first thing every morning, what could be better than that!" },
      { title: "Bhola's spotted cow", narration: "Just then Bhola the herder comes along with his cows. One spotted cow wins Hori's heart. Bhola paid eighty rupees for her. Hori has no money at home, and he still owes rent." },
      { title: "A hopeful promise", narration: "Bhola's wife died of heatstroke last year. Hori gives him hope that he will have a family again. Bhola's face lights up. Take the cow, he says, who is asking you for cash!" },
      { title: "The matter of fodder", narration: "The cow's rope is now in Hori's hand. Then Bhola tells him that there is no fodder left at home, and that the moneylender has refused him a loan. When Hori hears this, he changes his mind." },
      { title: "The rope goes back", narration: "He hands the rope back. To take a cow from a brother in trouble seems to him a sin. He promises to give Bhola some fodder. As he walks on he turns to look, and the spotted cow is swaying away like a queen." },
    ],
    cards: [
      ["Why does Hori hand back the rope?", "Because he does not want to gain from Bhola's trouble.", "He has longed for a cow for years. Yet once he learns of Bhola's distress, he thinks it a sin to take her. His goodness turns out stronger than his wish.", "It is a sin to take what is given in distress."],
      ["Why does visiting the landlord matter so much to Hori?", "He believes that staying on good terms is what keeps him safe.", "Everyone in the village has faced eviction or seizure. So Hori sees these visits less as respect than as his protection.", "It is thanks to keeping up these visits that we are still alive."],
      ["What does the cow mean to Hori?", "She is not just an animal but his oldest wish.", "He has no money and owes rent, and still he pictures seeing a cow every morning.", "The longing for a cow had long been stored up in Hori's heart too."],
      ["Is Hori completely simple and innocent?", "No. He can spot a chance, but there is a line he will not cross.", "He pleases Bhola with the hope of a new home. But when he hears of his trouble, the same Hori stops short of taking the cow.", "God willing, you will soon have a home again."],
      ["Why does Dhania watch Hori for so long?", "Perhaps she is worried for her husband.", "Hori has just said that he will never live to see sixty. After that, the way she stands there so long looks like worry.", "Dhania stood at the door and watched him for a long time."],
    ],
    teaser: [{ title: "A glimpse", narration: "A farmer, and a wish he has carried for years. A cow tied at his door. Hori has no money, but today that cow is standing right in front of him. Will he be able to bring her home?" }],
  },
  "bn-IN": {
    title: "গোদান: প্রথম অধ্যায়",
    scenes: [
      { title: "সকালের প্রস্তুতি", narration: "নমস্কার। আমি আপনাদের হোরির গল্প শোনাই। হোরি পাঁচ বিঘা জমির চাষি। বলদ দুটিকে জাবনা আর জল দিয়ে সে স্ত্রী ধনিয়ার কাছে লাঠি চায়। তাকে জমিদারের সঙ্গে দেখা করতে যেতে হবে, আর দেরি হয়ে যাওয়ার চিন্তা তার মনে।" },
      { title: "জমিদারের ভয়", narration: "ধনিয়া বলে, আগে কিছু খেয়ে নাও। কিন্তু হোরি দাঁড়ায় না। সে মনে করে, জমিদারের সঙ্গে দেখাসাক্ষাৎ রাখে বলেই এতদিন প্রাণটা বেঁচে আছে। গ্রামে কার জমি থেকে উচ্ছেদ আসেনি, কার জিনিস ক্রোক হয়নি!" },
      { title: "দরজায় ধনিয়া", narration: "হাসিঠাট্টায় বুড়ো বয়সের কথা ওঠে, আর হোরির মুখ ফসকে বেরিয়ে যায় যে ষাট পর্যন্ত পৌঁছানোই হবে না। সে চলে যায়। ধনিয়া দরজায় দাঁড়িয়ে অনেকক্ষণ তাকে দেখতে থাকে।" },
      { title: "একটি গাইয়ের সাধ", narration: "পথের দুই ধারে আখের খেত দুলছে। হোরির মনে বহু বছরের একটাই সাধ, দরজায় একটা গাই বাঁধা থাকবে। রোজ ভোরে উঠেই গাইয়ের দর্শন হলে আর কী চাই!" },
      { title: "ভোলার ছিটছিট গাই", narration: "এমন সময় ভোলা গোয়ালাকে তার গাইগুলি নিয়ে আসতে দেখা যায়। একটা ছিটছিট গাই দেখে হোরির মনে লোভ জাগে। ভোলা তার জন্য আশি টাকা দিয়েছে। হোরির ঘরে টাকা নেই, খাজনাও বাকি।" },
      { title: "একটি ভরসা", narration: "ভোলার স্ত্রী গত বছর লু লেগে মারা গেছে। হোরি তাকে আবার ঘর বাঁধার ভরসা দেয়। ভোলার মুখ উজ্জ্বল হয়ে ওঠে। সে বলে, গাই নিয়ে যাও, নগদ কে চাইছে!" },
      { title: "খড়ের কথা", narration: "গাইয়ের দড়ি এখন হোরির হাতে। তখন ভোলা জানায়, ঘরে আর খড় নেই, আর মহাজন ধার দিতে রাজি হয়নি। এ কথা শুনেই হোরির মন বদলে যায়।" },
      { title: "দড়ি ফেরত", narration: "সে দড়ি ফিরিয়ে দেয়। বিপদে পড়া ভাইয়ের গাই নেওয়া তার কাছে পাপ বলে মনে হয়। সে ভোলাকে খড় দেওয়ার কথা দেয়। যেতে যেতে ফিরে তাকায়, ছিটছিট গাইটি রানির মতো দুলতে দুলতে চলেছে।" },
    ],
    cards: [
      ["হোরি দড়ি ফিরিয়ে দেয় কেন?", "কারণ সে ভোলার বিপদের সুযোগ নিতে চায় না।", "গাই তার বহু বছরের সাধ। তবু ভোলার বিপদ জানামাত্র সেটি নেওয়া তার কাছে পাপ মনে হয়। তার ইচ্ছার চেয়ে তার সততাই বড় হয়ে ওঠে।", "বিপদের জিনিস নেওয়া পাপ।"],
      ["জমিদারের সঙ্গে দেখা করা হোরির কাছে এত জরুরি কেন?", "সে বিশ্বাস করে, এই মেলামেশাই তাকে বাঁচিয়ে রেখেছে।", "গ্রামে সবার উপরেই উচ্ছেদ বা ক্রোক এসেছে। তাই হোরি এই দেখাসাক্ষাৎকে সম্মানের চেয়ে বেশি নিজের সুরক্ষা মনে করে।", "এই মেলামেশা রাখার ফলেই এখনও প্রাণ বেঁচে আছে।"],
      ["হোরির কাছে গাইয়ের মানে কী?", "সেটি শুধু একটি পশু নয়, তার সবচেয়ে পুরোনো সাধ।", "তার কাছে টাকা নেই, খাজনাও বাকি, তবু সে রোজ সকালে গাইয়ের দর্শন কল্পনা করে।", "হোরির মনেও গাইয়ের সাধ বহুকাল ধরে জমে ছিল।"],
      ["হোরি কি পুরোপুরি সরল মানুষ?", "না, সে সুযোগ চেনে, কিন্তু একটা সীমা পেরোয় না।", "সে ভোলাকে আবার ঘর বাঁধার আশা দিয়ে খুশি করে। কিন্তু তার বিপদের কথা শুনে সেই হোরিই গাই নেওয়া থেকে থেমে যায়।", "ভগবান চাইলে শিগগিরই ঘর বসে যাবে।"],
      ["ধনিয়া হোরির দিকে এতক্ষণ তাকিয়ে থাকে কেন?", "হয়তো স্বামীর জন্য তার চিন্তা হচ্ছে।", "হোরি এইমাত্র বলে গেছে যে ষাট পর্যন্ত পৌঁছানো হবে না। তারপর তার এতক্ষণ দাঁড়িয়ে থাকা চিন্তার মতোই লাগে।", "ধনিয়া দরজায় দাঁড়িয়ে অনেকক্ষণ তাকে দেখতে থাকল।"],
    ],
    teaser: [{ title: "এক ঝলক", narration: "এক চাষি, আর বহু বছরের পুরোনো একটি সাধ। দরজায় বাঁধা একটি গাই। হোরির কাছে টাকা নেই, কিন্তু আজ সেই গাই তার সামনে দাঁড়িয়ে। সে কি তাকে ঘরে আনতে পারবে?" }],
  },
};

/** What can be played without live providers: Hindi is written in godaan.ts, the rest here. */
export const SAMPLE_LANGUAGES: Record<string, string[]> = { godaan: ["hi-IN", ...Object.keys(TRANSLATIONS)] };

const lines = (s: Omit<Translation, "cards">, cards: Card[]) => [s.title, ...[...s.scenes, ...s.teaser].flatMap(x => [x.title, x.narration]), ...cards.flat()];
const HINDI = lines(script, cards.map(c => [c.question, c.answer, c.reasoning, c.quote]));
export function translateSample(text: string, to: string): string {
  const at = HINDI.indexOf(text), t = TRANSLATIONS[to];
  if (at < 0 || !t) throw new Fatal(`No sample translation into ${to} for this text`);
  return lines(t, t.cards)[at]!;
}
