// SAMPLE DATA, translated by hand from the Hindi sample in godaan.ts. A fluent reader should review the Bengali.
import { Fatal } from "../pipeline/errors.ts";
import { script } from "./godaan.ts";

type Text = { title: string; narration: string };
type Translation = { title: string; scenes: Text[]; teaser: Text[] };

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
    teaser: [{ title: "এক ঝলক", narration: "এক চাষি, আর বহু বছরের পুরোনো একটি সাধ। দরজায় বাঁধা একটি গাই। হোরির কাছে টাকা নেই, কিন্তু আজ সেই গাই তার সামনে দাঁড়িয়ে। সে কি তাকে ঘরে আনতে পারবে?" }],
  },
};

/** What can be played without live providers: Hindi is written in godaan.ts, the rest here. */
export const SAMPLE_LANGUAGES: Record<string, string[]> = { godaan: ["hi-IN", ...Object.keys(TRANSLATIONS)] };

const lines = (s: Translation) => [s.title, ...[...s.scenes, ...s.teaser].flatMap(x => [x.title, x.narration])];
export function translateSample(text: string, to: string): string {
  const at = lines(script).indexOf(text), t = TRANSLATIONS[to];
  if (at < 0 || !t) throw new Fatal(`No sample translation into ${to} for this text`);
  return lines(t)[at]!;
}
