import type { Book } from "./api.ts";
import { languageName, originalStoryLanguage } from "./languages.ts";

export const TARGETS = ["amazon", "flipkart", "free"] as const;
export type Target = (typeof TARGETS)[number];
type Shop = Exclude<Target, "free">;
export type BuyLinks = Record<string, Partial<Record<Shop, string>>>;

const SHOPS: Record<Shop, { hosts: string[]; search: string }> = {
  amazon: { hosts: ["www.amazon.in", "amazon.in"], search: "https://www.amazon.in/s?k=" },
  flipkart: { hosts: ["www.flipkart.com", "flipkart.com"], search: "https://www.flipkart.com/search?q=" },
};
export function isShopLink(shop: Shop, url: string): boolean {
  try {
    const u = new URL(url);
    return u.protocol === "https:" && SHOPS[shop].hosts.includes(u.host) && !u.username;
  } catch { return false; }
}

/** Links come from stored, checked data or from this code. Never from a model. */
export function bookLinks(book: Book, language: string): Record<Target, string> {
  const own = language === originalStoryLanguage(book.originalLanguage);
  const words = [(own && book.titleNative) || book.title, (own && book.author.nameNative) || book.author.name, languageName(language)].join(" ");
  const shop = (name: Shop) => {
    const stored = book.buyLinks[language]?.[name];
    return stored && isShopLink(name, stored) ? stored : SHOPS[name].search + encodeURIComponent(words);
  };
  return { amazon: shop("amazon"), flipkart: shop("flipkart"), free: book.source.url };
}
