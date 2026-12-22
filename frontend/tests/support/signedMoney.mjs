/**
 * The signed dollar amounts drawn inside `selector`, in reading order, each with the side of its $ the
 * sign is drawn on. ADR 0037 puts the sign before the $, on the left, in Arabic too, which the text
 * alone cannot show. browser.evaluate sends this function as source text, so it must stay
 * self-contained.
 */
export function signedMoney(selector) {
  const found = [];
  const centre = (node, at) => {
    const range = document.createRange();
    range.setStart(node, at);
    range.setEnd(node, at + 1);
    const box = range.getBoundingClientRect();
    return box.left + box.width / 2;
  };
  for (const root of document.querySelectorAll(selector)) {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      // The browser draws an <option> itself, so its text has no position to measure.
      if (node.parentElement.closest('option') || !node.parentElement.checkVisibility()) continue;
      for (const match of node.nodeValue.matchAll(/[+−-]\$[\d,]+(?:\.\d+)?/g)) {
        found.push({ text: match[0], sign: centre(node, match.index) < centre(node, match.index + 1) ? 'left' : 'right' });
      }
    }
  }
  return found;
}
