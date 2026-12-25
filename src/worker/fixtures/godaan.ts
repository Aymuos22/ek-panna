// SAMPLE DATA, written by hand from chapter 1 of Godaan. Quotes are copied from the source text.
import type { DraftCard } from "../pipeline/cards.ts";
import type { Script } from "../pipeline/story.ts";

const EVENTS = {
  start: ["Hori feeds the bullocks and speaks to his wife Dhania", "होरीराम ने दोनों बैलों को सानी-पानी देकर अपनी स्त्री धनिया से कहा"],
  late: ["He fears he will be too late to meet the landlord", "मुझे यह चिन्ता है कि अबेर हो गयी तो मालिक से भेंट न होगी"],
  eat: ["Dhania asks him to eat first", "इसी से तो कहती हूँ, कुछ जलपान कर लो"],
  safe: ["He believes these visits have kept him safe", "यह इसी मिलते-जुलते रहने का परसाद है कि अब तक जान बची हुई है"],
  evict: ["Everyone in the village has faced eviction or seizure", "किस पर बेदख़ली नहीं आयी, किस पर कुड़की नहीं आयी"],
  sixty: ["He says he will not live to sixty", "साठे तक पहुँचने की नौबत न आने पायेगी धनिया!"],
  watch: ["Dhania watches him go", "धनिया द्वार पर खड़ी उसे देर तक देखती रही"],
  cane: ["He walks between fields of sugarcane", "पगडंडी के दोनों ओर ऊख के पौधों की लहराती हुई हरियाली देख कर"],
  morning: ["He imagines seeing a cow each morning", "सबेरे-सबेरे गऊ के दर्शन हो जायँ तो क्या कहना"],
  longing: ["He has always longed for a cow", "होरी के मन में भी गऊ की लालसा चिरकाल से संचित चली आती थी"],
  land: ["He farms five bighas", "पाँच बीघे के किसान की बिसात ही क्या?"],
  bhola: ["Bhola the herder comes by with his cows", "भोला अपनी गायें लिये इसी तरफ़ चला आ रहा है"],
  poor: ["Hori has no money and owes rent", "घर में रुपए नहीं हैं, अभी तक लगान नहीं चुकाया जा सका"],
  price: ["Bhola paid eighty rupees for the cow", "इसके अस्सी रुपए देने पड़े"],
  widower: ["Bhola's wife died of heatstroke last year", "गत वर्ष भोला की स्त्री लू लग जाने से मर गई थी"],
  match: ["Hori gives him hope of marrying again", "भगवान् चाहेंगे, तो जल्दी घर बस जायगा"],
  credit: ["Bhola does not ask for cash", "तो तुमसे नगद मांगता कौन है भाई?"],
  rope: ["Bhola hands him the cow's rope", "भोला ने गाय की पगहिया होरी के हाथ में देते हुए कहा"],
  fodder: ["Bhola has no fodder left", "घर में चंगुल-भर भी भूसा नहीं रहा"],
  refused: ["The moneylender has refused him", "महाजन का पहला ही नहीं चुका। उसने इनकार कर दिया"],
  returned: ["Hori hands the rope back", "पगहिया को भोला के हाथ में लौटाता हुआ बोला"],
  promise: ["He promises Bhola fodder", "थोड़ा-सा भूसा बचा है, वह तुम्हें दूँगा"],
  sin: ["He holds it a sin to profit from distress", "संकट की चीज़ लेना पाप है"],
  queen: ["The spotted cow walks away like a queen", "मन्द-गति से झूमती चली जाती थी, जैसे बाँदियों के बीच में कोई रानी हो"],
} as const;
type Key = keyof typeof EVENTS;
const keys = Object.keys(EVENTS) as Key[];
const ids = (...names: Key[]) => names.map(k => `e${keys.indexOf(k) + 1}`);

export const events = keys.map(k => ({ text: EVENTS[k][0], quote: EVENTS[k][1] }));
export const characters = [
  { name: "होरी", role: "पाँच बीघे का किसान" }, { name: "धनिया", role: "होरी की स्त्री" }, { name: "भोला", role: "ग्वाला" },
];
export const bible = { summary: "होरी को एक गाय की साध है, पर वह संकट में पड़े भोला की गाय नहीं लेता।", tone: "सरल, करुण, हल्का हास्य", setting: "A farming village in India", characters, eventIds: ids(...keys) };

export const script: Script = {
  title: "गोदान: पहला अध्याय",
  scenes: [
    { title: "सुबह की तैयारी", eventIds: ids("start", "late", "land"), visual: "farmer, wife and bullocks outside a hut",
      narration: "नमस्कार। मैं आपको होरी की कहानी सुनाता हूँ। होरी पाँच बीघे का किसान है। बैलों को सानी-पानी देकर वह अपनी स्त्री धनिया से लाठी माँगता है। उसे मालिक से मिलने जाना है, और देर हो जाने की चिंता है।" },
    { title: "मालिक का डर", eventIds: ids("eat", "safe", "evict"), visual: "farmer and wife talking beside a hut",
      narration: "धनिया कहती है, पहले कुछ जलपान कर लो। पर होरी नहीं रुकता। वह मानता है कि मालिक से मिलते-जुलते रहने से ही अब तक जान बची है। गाँव में किस पर बेदख़ली नहीं आई, किस पर कुड़की नहीं आई!" },
    { title: "द्वार पर धनिया", eventIds: ids("sixty", "watch"), visual: "wife at the door of a hut, farmer walking away on a path",
      narration: "हँसी-हँसी में बुढ़ापे की बात चलती है, और होरी के मुँह से निकल जाता है कि साठ तक पहुँचने की नौबत ही न आएगी। वह चला जाता है। धनिया द्वार पर खड़ी उसे देर तक देखती रहती है।" },
    { title: "एक गाय की साध", eventIds: ids("cane", "morning", "longing"), visual: "farmer on a path through sugarcane under the sun",
      narration: "पगडंडी के दोनों ओर ऊख लहरा रही है। होरी के मन में बरसों से एक ही साध है, द्वार पर एक गाय बँधी हो। सबेरे-सबेरे गऊ के दर्शन हो जाएँ, तो क्या कहना!" },
    { title: "भोला की कबरी गाय", eventIds: ids("bhola", "poor", "price"), visual: "herder with a spotted cow meets a farmer on a path",
      narration: "तभी भोला ग्वाला अपनी गायें लिए आता दिखता है। एक कबरी गाय पर होरी का मन ललचा जाता है। भोला ने उसके अस्सी रुपये दिए हैं। होरी के घर में रुपये नहीं हैं, लगान भी बाक़ी है।" },
    { title: "एक भरोसा", eventIds: ids("widower", "match", "credit"), visual: "farmer and herder talking under a tree",
      narration: "भोला की स्त्री पिछले साल लू लगने से मर गई थी। होरी उसका घर फिर बसाने का भरोसा देता है। भोला का चेहरा खिल उठता है। वह कहता है, गाय ले जाओ, नक़द कौन माँगता है!" },
    { title: "भूसे की बात", eventIds: ids("rope", "fodder", "refused"), visual: "farmer with a spotted cow, herder under a tree",
      narration: "गाय की पगहिया अब होरी के हाथ में है। तब भोला बताता है कि घर में भूसा नहीं बचा, और महाजन ने उधार देने से इनकार कर दिया है। यह सुनते ही होरी का मन बदल जाता है।" },
    { title: "पगहिया वापस", eventIds: ids("returned", "promise", "sin", "queen"), visual: "spotted cow and herder walking away on a path, farmer under the sun",
      narration: "वह पगहिया लौटा देता है। संकट में पड़े भाई की गाय लेना उसे पाप लगता है। वह भोला को भूसा देने का वचन देता है। चलते-चलते मुड़कर देखता है, कबरी गाय रानी की तरह झूमती चली जा रही है।" },
  ],
  teaser: [
    { title: "झलक", eventIds: ids("longing", "poor", "bhola"), imageFromScene: 4,
      narration: "एक किसान, और बरसों पुरानी एक साध। द्वार पर बँधी एक गाय। होरी के पास रुपये नहीं हैं, पर आज वह गाय उसके सामने खड़ी है। क्या वह उसे घर ला पाएगा?" },
  ],
};

const card = (about: Key, also: Key[], question: string, answer: string, reasoning: string): DraftCard =>
  ({ question, answer, reasoning, quote: EVENTS[about][1], eventIds: ids(about, ...also) });
export const cards: DraftCard[] = [
  card("sin", ["returned", "fodder"], "होरी पगहिया क्यों लौटा देता है?", "क्योंकि वह भोला की मजबूरी का लाभ नहीं उठाना चाहता।",
    "गाय उसकी बरसों की साध है। फिर भी भोला का संकट जानते ही वह उसे लेना पाप मानता है। उसकी नेकी उसकी चाह से बड़ी निकलती है।"),
  card("safe", ["evict", "late"], "मालिक से मिलना होरी को इतना ज़रूरी क्यों लगता है?", "वह मानता है कि यही मेल-जोल उसे बचाए हुए है।",
    "गाँव में सब पर बेदख़ली या कुड़की आ चुकी है। इसलिए होरी इन मुलाक़ातों को आदर से ज़्यादा अपनी सुरक्षा समझता है।"),
  card("longing", ["morning", "poor"], "होरी के लिए गाय का क्या अर्थ है?", "वह सिर्फ़ एक पशु नहीं, उसकी सबसे पुरानी साध है।",
    "उसके पास रुपये नहीं हैं और लगान बाक़ी है, फिर भी वह हर सुबह गाय के दर्शन की कल्पना करता है।"),
  card("match", ["widower", "credit", "sin"], "क्या होरी पूरी तरह सीधा-सादा है?", "नहीं, वह मौक़ा पहचानता है, पर एक हद से आगे नहीं जाता।",
    "वह भोला को घर बसाने की आशा देकर खुश करता है। पर उसका संकट सुनकर वही होरी गाय लेने से रुक जाता है।"),
  card("watch", ["sixty"], "धनिया होरी को देर तक क्यों देखती रहती है?", "शायद उसे अपने पति की चिंता है।",
    "होरी अभी कह गया है कि साठ तक पहुँचने की नौबत न आएगी। इसके बाद उसका देर तक खड़े रहना चिंता जैसा लगता है।"),
];
