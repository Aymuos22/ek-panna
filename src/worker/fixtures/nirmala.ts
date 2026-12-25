// SAMPLE DATA, written by hand from chapter 1 of Nirmala. Quotes are copied from the source text.
import type { DraftCard } from "../pipeline/cards.ts";
import type { Script } from "../pipeline/story.ts";

const EVENTS = {
  sisters: ["Udaybhanulal has two daughters, Nirmala and Krishna", "जिनमें बड़ी का नाम निर्मला; और छोटी का कृष्णा था"],
  dolls: ["The sisters hold grand weddings for their dolls", "दोनों गुड़ियों का धूम-धाम से ब्याह करती थीं"],
  match: ["Nirmala's marriage to Bhuvanmohan Sinha is settled", "भुवनमोहन सिन्हा से बात पक्की हो गई है"],
  dowry: ["The groom's father says he does not care about a dowry", "वर के पिता ने स्वयं कह दिया कि मुझे दहेज की परवाह नहीं"],
  fear: ["The news fills Nirmala with an unknown fear", "रोम-रोम में एक अज्ञात भय का सञ्चार हो गया है"],
  roof: ["At dusk Nirmala sits alone on the roof", "निर्मला छत पर जाकर अकेली बैठी आकाश की ओर तृषित नेत्रों से ताक रही थी"],
  home: ["Nirmala says girls have no home of their own", "हम लड़कियाँ हैं, हमारा घर कहीं नहीं होता"],
  music: ["Chandar is thrilled that there will be music", "अब तो बाजे बजेंगे, दीदी दुल्हन बनेंगी"],
  alone: ["Krishna goes out and leaves her alone", "चन्द्रभानु और कृष्णा चले गए; पर निर्मला अकेली बैठी रह गई"],
  turned: ["In a dream a boatman turns Nirmala away", "तेरे लिए यहाँ जगह नहीं है"],
  broken: ["A broken boat comes for her instead", "पेंदा फटा हुआ है, तख्ते टूटे हुए, नाव में पानी भरा हुआ है"],
  bail: ["She bails out water, but it keeps rising", "पर पानी बढ़ता ही चला जाता है"],
  wake: ["She wakes to find her mother shaking her shoulder", "देखा तो माता सामने खड़ी उसका कन्धा पकड़ कर हिला रही थीं"],
} as const;
type Key = keyof typeof EVENTS;
const keys = Object.keys(EVENTS) as Key[];
const ids = (...names: Key[]) => names.map(k => `e${keys.indexOf(k) + 1}`);

export const events = keys.map(k => ({ text: EVENTS[k][0], quote: EVENTS[k][1] }));
export const characters = [{ name: "निर्मला", role: "बड़ी बेटी" }, { name: "कृष्णा", role: "छोटी बेटी" }, { name: "उदयभानुलाल", role: "वकील, दोनों के पिता" }];
export const bible = {
  summary: "निर्मला का विवाह तय होता है, और उसके मन में एक अनजाना डर बैठ जाता है।", tone: "कोमल, करुण", setting: "A lawyer's family house in a north Indian town",
  characters, eventIds: ids(...keys),
};

export const script: Script = {
  title: "निर्मला: पहला परिच्छेद",
  scenes: [
    { title: "दो बहनें", eventIds: ids("sisters", "dolls"), visual: "two girls in front of a house",
      narration: "नमस्कार। आज मैं आपको निर्मला की कहानी सुनाता हूँ। बाबू उदयभानुलाल वकील हैं। उनकी दो बेटियाँ हैं, बड़ी निर्मला और छोटी कृष्णा। दोनों चंचल हैं, और अपनी गुड़ियों का ब्याह बड़ी धूम-धाम से करती हैं।" },
    { title: "बात पक्की हुई", eventIds: ids("match", "dowry"), visual: "father standing beside a house under a tree",
      narration: "एक दिन पिता निर्मला का विवाह तय कर देते हैं। वर के पिता कहते हैं कि उन्हें दहेज की परवाह नहीं। यह सुनकर उदयभानुलाल खुशी से फूले नहीं समाते, क्योंकि पैसा जोड़ना उन्हें कभी आया ही नहीं।" },
    { title: "छत पर अकेली", eventIds: ids("fear", "roof", "home"), visual: "girl alone beside a house, sun low in the sky",
      narration: "पर निर्मला के मन में एक अनजाना डर बैठ गया है। साँझ को वह छत पर अकेली बैठी आकाश को ताकती है। कृष्णा उसे ढूँढ़ती हुई आती है। निर्मला उससे कहती है कि लड़कियों का अपना घर कहीं नहीं होता।" },
    { title: "बाजे बजेंगे", eventIds: ids("music", "alone"), visual: "two girls near a house and a tree",
      narration: "तभी भाई चन्दर धम-धम करता आ पहुँचता है। उसे तो बस बाजों और आतिशबाज़ी की खुशी है। वह कृष्णा को घुमाने ले जाता है, और निर्मला फिर अकेली रह जाती है। रोते-रोते उसकी आँख लग जाती है।" },
    { title: "टूटी हुई नाव", eventIds: ids("turned", "broken", "bail", "wake"), visual: "girl by a river at night, an empty boat",
      narration: "सपने में वह एक नदी के किनारे खड़ी है। सुंदर नाव का मल्लाह उसे बैठाने से मना कर देता है। उसके लिए एक टूटी नाव आती है, जिसमें पानी भरता ही जाता है। नाव डूबने लगती है, वह चीख उठती है, और देखती है कि माँ सामने खड़ी उसे जगा रही हैं।" },
  ],
  teaser: [
    { title: "झलक", eventIds: ids("dolls", "match", "fear"), imageFromScene: 3,
      narration: "कल तक वह गुड़ियों का ब्याह रचाती थी। आज उसका अपना विवाह तय हो गया है। घर में सब खुश हैं, पर निर्मला के मन में एक अनजाना डर है। आख़िर वह किस बात से डरती है?" },
  ],
};

const card = (about: Key, also: Key[], question: string, answer: string, reasoning: string): DraftCard =>
  ({ question, answer, reasoning, quote: EVENTS[about][1], eventIds: ids(about, ...also) });
export const cards: DraftCard[] = [
  card("broken", ["turned", "bail", "fear"], "सपने की टूटी नाव क्या कहती है?", "वह निर्मला के विवाह के डर का रूप हो सकती है।",
    "अच्छी नाव में उसे जगह नहीं मिलती, और जो नाव उसके लिए भेजी जाती है वह डूबती है। जागते हुए भी वह इसी अनजाने कल से डरी हुई थी।"),
  card("home", ["roof"], "निर्मला अपने ही घर को अपना क्यों नहीं मानती?", "क्योंकि विवाह के बाद उसे यह घर छोड़ना होगा।",
    "वह कृष्णा को समझाती है कि लड़कियाँ घर से भेज दी जाती हैं और लड़के नहीं। इसलिए जन्म का घर भी उसे पराया लगने लगता है।"),
  card("music", ["fear", "alone"], "चन्दर और निर्मला एक ही ख़बर को अलग-अलग क्यों देखते हैं?", "चन्दर के लिए वह उत्सव है, निर्मला के लिए विदाई।",
    "चन्दर बाजों और आतिशबाज़ी की बात करता है। निर्मला को घर से दूर जाने और अकेले रह जाने का डर है।"),
];
