import type { ChatKind } from "./api.ts";

/** Ways into a talk with an author: two questions, and the wish for another ending. Written by hand; a fluent reader should review each language. */
const TEXTS: Record<string, readonly [string, string, string]> = {
  "hi-IN": ["आपने कहानी का अंत ऐसा क्यों रखा?", "कहानी में किसका दुख आपको सबसे बड़ा लगता है?", "इस कहानी का एक दूसरा अंत सोचिए।"],
  "bn-IN": ["গল্পের শেষটা আপনি এমন করলেন কেন?", "গল্পে কার দুঃখ আপনার সবচেয়ে বড় মনে হয়?", "এই গল্পের অন্য একটা শেষ ভাবুন।"],
  "en-IN": ["Why did you end the story this way?", "Whose sorrow in the story seems the greatest to you?", "Imagine a different ending for this story."],
  "gu-IN": ["તમે વાર્તાનો અંત આવો કેમ રાખ્યો?", "વાર્તામાં કોનું દુઃખ તમને સૌથી મોટું લાગે છે?", "આ વાર્તાનો એક બીજો અંત કલ્પો."],
  "kn-IN": ["ಕಥೆಯನ್ನು ನೀವು ಹೀಗೆ ಏಕೆ ಮುಗಿಸಿದಿರಿ?", "ಕಥೆಯಲ್ಲಿ ಯಾರ ದುಃಖ ನಿಮಗೆ ಅತಿ ದೊಡ್ಡದೆನಿಸುತ್ತದೆ?", "ಈ ಕಥೆಗೆ ಬೇರೊಂದು ಅಂತ್ಯವನ್ನು ಕಲ್ಪಿಸಿ."],
  "ml-IN": ["കഥ ഇങ്ങനെ അവസാനിപ്പിച്ചത് എന്തിനാണ്?", "കഥയിൽ ആരുടെ ദുഃഖമാണ് ഏറ്റവും വലുതെന്ന് നിങ്ങൾക്ക് തോന്നുന്നത്?", "ഈ കഥയ്ക്ക് മറ്റൊരു അവസാനം സങ്കൽപ്പിക്കൂ."],
  "mr-IN": ["तुम्ही कथेचा शेवट असा का केला?", "कथेत कोणाचे दुःख तुम्हाला सर्वात मोठे वाटते?", "या कथेचा एक वेगळा शेवट कल्पून सांगा."],
  "od-IN": ["ଆପଣ କାହାଣୀର ଶେଷ ଏପରି କାହିଁକି କଲେ?", "କାହାଣୀରେ କାହାର ଦୁଃଖ ଆପଣଙ୍କୁ ସବୁଠାରୁ ବଡ଼ ଲାଗେ?", "ଏହି କାହାଣୀର ଅନ୍ୟ ଏକ ଶେଷ କଳ୍ପନା କରନ୍ତୁ।"],
  "pa-IN": ["ਤੁਸੀਂ ਕਹਾਣੀ ਦਾ ਅੰਤ ਇਸ ਤਰ੍ਹਾਂ ਕਿਉਂ ਕੀਤਾ?", "ਕਹਾਣੀ ਵਿੱਚ ਕਿਸ ਦਾ ਦੁੱਖ ਤੁਹਾਨੂੰ ਸਭ ਤੋਂ ਵੱਡਾ ਲੱਗਦਾ ਹੈ?", "ਇਸ ਕਹਾਣੀ ਦਾ ਕੋਈ ਹੋਰ ਅੰਤ ਸੋਚੋ।"],
  "ta-IN": ["கதையை ஏன் இப்படி முடித்தீர்கள்?", "கதையில் யாருடைய துயரம் மிகப் பெரியது என்று நினைக்கிறீர்கள்?", "இந்தக் கதைக்கு வேறொரு முடிவைக் கற்பனை செய்யுங்கள்."],
  "te-IN": ["కథను మీరు ఇలా ఎందుకు ముగించారు?", "కథలో ఎవరి దుఃఖం మీకు అన్నిటికంటే పెద్దదిగా అనిపిస్తుంది?", "ఈ కథకు మరో ముగింపును ఊహించండి."],
};
/** cards: questions from the book's own flashcards in that language. */
export const startersFor = (language: string, cards: string[] = []): { text: string; kind: ChatKind }[] => {
  const [why, whose, other] = TEXTS[language] ?? TEXTS["en-IN"]!;
  return [...[why, ...(cards.length ? cards.slice(0, 1) : [whose])].map(text => ({ text, kind: "say" as const })), { text: other, kind: "ending" }];
};
/** One message to an author, typed or spoken. */
export const CHAT_LIMIT = 500;
