/** Match literal text in a RegExp constructor, outside a character class. */
export const escaped = (words) => words.replace(/[.+*?^${}()|[\]\\]/g, '\\$&');
