// A short wish is written as large as the wall allows. The letters get smaller in a few steps, not with every letter typed.
const STEPS = [14, 26, 45, 75, 120, 200, 330, 560, 1000, 2400];
/** The square root of how much is written: styles/wish.css divides the size of the slab by it. A new line counts as a dozen letters. */
export function sizeOf(text: string) {
  const much = text.length + (text.match(/\n/g)?.length ?? 0) * 12;
  return Math.sqrt(STEPS.find((most) => much <= most) ?? 2400).toFixed(2);
}
/** From here on the letters of the shop would be too small to read well: a long wish stands in the letters of the text. */
export const isLong = (text: string) => text.length > 120;
