/** How Arabic words are written on a product, and how they are made. The names are the server's (StoreCustomerSceneEditRequest). */
export type Hand = 'naskh' | 'ruqaa' | 'kufi';
export type Craft = 'shell' | 'laser';
/** What a customer wants to be different on a product: `text` is read on it, letter for letter, and `wish` is everything else, in their own words. */
export type Asked = { text: string; hand: Hand | null; craft: Craft | null; wish: string };
/** A finished picture of a product. `asked` is what it was made from: the customer may have written something else since. */
export type Made = { id: number; address: string; product: number; asked: Asked };
/**
 * A picture that the assistant offers in the conversation, as plain JSON: with words on a product, with another change, or of
 * a product in the customer's room. `product` is null until the customer has chosen among several; `ready`: nothing is left
 * to ask, so one button is enough.
 */
export type Picture = Asked & { kind: 'writing' | 'change' | 'room'; product: number | null; ready: boolean; made?: Made };

/** The most characters of `text`, and of `wish`. */
export const LONGEST_TEXT = 60, LONGEST_WISH = 1000;
export const hasArabic = (text: string) => /\p{Script=Arabic}/u.test(text);
/** One way to write each letter, and one space between the words. */
export const plain = (text: string) => text.normalize('NFC').replace(/\s+/gu, ' ').trim();
