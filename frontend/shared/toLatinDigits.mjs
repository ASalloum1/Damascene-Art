// Text that arrives already written, such as the assistant's chat replies, can
// carry Eastern Arabic (U+0660-0669) or Persian (U+06F0-06F9) digits. This maps
// both to 0-9 and leaves every other character, separators included, as it is.
const NON_LATIN_DIGITS = /[\u0660-\u0669\u06f0-\u06f9]/g;

export function toLatinDigits(text) {
  return text.replace(NON_LATIN_DIGITS, (digit) => String((digit.charCodeAt(0) - 0x0660) % 0x90));
}

export function toLatinDecimal(text) {
  return toLatinDigits(text).replace(/\u066b/g, '.');
}
