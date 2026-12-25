import type { BuyLinks } from "../src/shared/links.ts";

// Every book in the library. scripts/seed.ts runs the rights check on each before it reaches the database.
export const GENRES = {
  "social-novel": "Social novels",
  "love-story": "Love stories",
  "historical-fiction": "Historical fiction",
} as const;

export type CatalogAuthor = {
  id: string; name: string; nameNative: string | null; aliases: string;
  birthYear: number; deathYear: number; deathSourceUrl: string;
  portraitSourceUrl?: string; portraitLicense?: string;
  narratorGender: "male" | "female";
  /** Replaces the usual voice in the author's own language. */
  voice?: string;
};
export type CatalogBook = {
  id: string; authorId: string; genreId: keyof typeof GENRES;
  title: string; titleNative: string | null; aliases: string; description: string;
  originalLanguage: string; publishedYear: number;
  textLanguage: string; textSourceUrl: string; textLicense: string;
  translator?: string; translatorDeathYear?: number;
  wikidataId: string;
  /** Only links a person has opened and checked. Others become a shop search. */
  buyLinks?: BuyLinks;
};

export const AUTHORS: CatalogAuthor[] = [
  { id: "premchand", name: "Premchand", nameNative: "प्रेमचंद", aliases: "Munshi Premchand, Prem Chand, प्रेमचन्द, मुंशी प्रेमचंद",
    birthYear: 1880, deathYear: 1936, deathSourceUrl: "https://www.wikidata.org/wiki/Q174152",
    portraitSourceUrl: "https://commons.wikimedia.org/wiki/File:Munshi_Premchand_with_wife_Shivrani_Devi.jpg", portraitLicense: "PD-India-photo-1958",
    narratorGender: "male", voice: "shubh_hi_stories_dramatic" },
  { id: "tagore", name: "Rabindranath Tagore", nameNative: "রবীন্দ্রনাথ ঠাকুর", aliases: "Rabindranath Thakur, Robindronath, रवींद्रनाथ टैगोर",
    birthYear: 1861, deathYear: 1941, deathSourceUrl: "https://www.wikidata.org/wiki/Q7241", narratorGender: "male" },
  { id: "sarat-chandra", name: "Sarat Chandra Chattopadhyay", nameNative: "শরৎচন্দ্র চট্টোপাধ্যায়", aliases: "Saratchandra Chatterjee, Sharat Chandra, Sharatchandra, शरतचंद्र चट्टोपाध्याय",
    birthYear: 1876, deathYear: 1938, deathSourceUrl: "https://www.wikidata.org/wiki/Q404622",
    portraitSourceUrl: "https://commons.wikimedia.org/wiki/File:Sarat_Chandra_Chattopadhyay_portrait.jpg", portraitLicense: "PD-India, PD-1996", narratorGender: "male" },
  { id: "bankim-chandra", name: "Bankim Chandra Chattopadhyay", nameNative: "বঙ্কিমচন্দ্র চট্টোপাধ্যায়", aliases: "Bankimchandra Chatterjee, बंकिमचंद्र चट्टोपाध्याय",
    birthYear: 1838, deathYear: 1894, deathSourceUrl: "https://www.wikidata.org/wiki/Q377881", narratorGender: "male" },
  { id: "jane-austen", name: "Jane Austen", nameNative: null, aliases: "जेन ऑस्टेन, জেন অস্টেন",
    // Wikidata also carries a stray 1877. The check gives the same answer for either.
    birthYear: 1775, deathYear: 1817, deathSourceUrl: "https://www.wikidata.org/wiki/Q36322",
    portraitSourceUrl: "https://commons.wikimedia.org/wiki/File:CassandraAusten-JaneAusten(c.1810)_hires.jpg", portraitLicense: "Public domain: drawn about 1810 by Cassandra Austen (died 1845)", narratorGender: "female" },
];

const PD_TEXT = (author: string, year: number) => `Public domain in India (${author} died in ${year})`;

// Descriptions are written from the opening chapters of each text and give away nothing later.
export const BOOKS: CatalogBook[] = [
  { id: "godaan", wikidataId: "Q904382", authorId: "premchand", genreId: "social-novel", title: "Godaan", titleNative: "गोदान", aliases: "Godan, The Gift of a Cow, गो-दान",
    description: "Hori, a farmer, sets out to call on his landlord. He has always longed to own a cow, and on the road he meets a herder with one to sell.",
    originalLanguage: "hi-IN", publishedYear: 1936, textLanguage: "hi-IN",
    textSourceUrl: "https://hi.wikisource.org/wiki/प्रेमचंद_रचनावली_६", textLicense: PD_TEXT("Premchand", 1936) },
  { id: "gora", wikidataId: "Q28003160", authorId: "tagore", genreId: "social-novel", title: "Gora", titleNative: "গোরা", aliases: "गोरा",
    description: "In Calcutta, Binoy has finished college and can't settle on what to do next. Then a carriage accident outside his door brings a young woman and an elderly gentleman into his home.",
    originalLanguage: "bn-IN", publishedYear: 1910, textLanguage: "bn-IN",
    textSourceUrl: "https://bn.wikisource.org/wiki/গোরা_(রবীন্দ্রনাথ_ঠাকুর)", textLicense: PD_TEXT("Rabindranath Tagore", 1941) },
  { id: "devdas", wikidataId: "Q11169650", authorId: "sarat-chandra", genreId: "love-story", title: "Devdas", titleNative: "দেবদাস", aliases: "Debdas, देवदास",
    description: "Devdas and Parvati have been close since their days at the village school. When her family suggests that they marry, his parents think the match is beneath them.",
    originalLanguage: "bn-IN", publishedYear: 1917, textLanguage: "bn-IN",
    textSourceUrl: "https://bn.wikisource.org/wiki/দেবদাস_(শরৎচন্দ্র_চট্টোপাধ্যায়)", textLicense: PD_TEXT("Sarat Chandra Chattopadhyay", 1938) },
  { id: "anandamath", wikidataId: "Q3124055", authorId: "bankim-chandra", genreId: "historical-fiction", title: "Anandamath", titleNative: "আনন্দমঠ", aliases: "Anandmath, Anondomoth, The Abbey of Bliss, आनंदमठ",
    description: "Famine has emptied a village in Bengal. Mahendra and Kalyani leave home with their small daughter, and are soon separated.",
    originalLanguage: "bn-IN", publishedYear: 1882, textLanguage: "bn-IN",
    textSourceUrl: "https://bn.wikisource.org/wiki/আনন্দমঠ_(১৮৮৩)", textLicense: PD_TEXT("Bankim Chandra Chattopadhyay", 1894) },
  { id: "pride-and-prejudice", wikidataId: "Q170583", authorId: "jane-austen", genreId: "love-story", title: "Pride and Prejudice", titleNative: null, aliases: "प्राइड एंड प्रेजुडिस",
    description: "A rich young man rents the house near the Bennets, and Mrs. Bennet is determined that he will marry one of her five daughters.",
    originalLanguage: "en-GB", publishedYear: 1813, textLanguage: "en-GB",
    textSourceUrl: "https://www.gutenberg.org/ebooks/1342", textLicense: PD_TEXT("Jane Austen", 1817) },
];
