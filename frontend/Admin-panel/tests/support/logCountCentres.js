// The requests log's four count boxes (#245, owner 13 Dec 2026): how far each box's label
// sits from the box's middle across, and how far its drawn number sits from the middle of the
// space below the label, across and down, in px. The number is measured by its drawn ink from
// the font's own metrics, as tests/custom-order-step-marker.e2e.ts in customer-guest does:
// its baseline (the text's box top plus the font's ascent) less half its ink height, and its
// ink's left and right edges from the start of the text. Runs in the page.
export function logCountOffsets() {
  const round = (n) => Math.round(n * 100) / 100;
  const context = document.createElement('canvas').getContext('2d');
  context.direction = 'ltr';
  context.textAlign = 'left';
  const boxes = document.querySelectorAll('section[aria-label="السجلّ"] header dl:nth-of-type(2) > div, section[aria-label="Log"] header dl:nth-of-type(2) > div');
  return Array.from(boxes).map((box) => {
    const rect = box.getBoundingClientRect();
    // The box's inside, without its divider line (clientWidth would round to whole px).
    const edges = getComputedStyle(box);
    const left = rect.left + parseFloat(edges.borderLeftWidth);
    const right = rect.right - parseFloat(edges.borderRightWidth);
    const bottom = rect.bottom - parseFloat(edges.borderBottomWidth);
    // The label's drawn content (icon and word), not its box, which may fill the width.
    const term = box.querySelector('dt');
    const labelRange = document.createRange();
    labelRange.selectNodeContents(term);
    const label = labelRange.getBoundingClientRect();
    const labelBox = term.getBoundingClientRect();

    const number = box.querySelector('dd');
    const walker = document.createTreeWalker(number, NodeFilter.SHOW_TEXT, { acceptNode: (n) => (n.data.trim() ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP) });
    const text = walker.nextNode();
    const style = getComputedStyle(text.parentElement);
    // A canvas draws default figures only, so it measures the glyphs the box draws only then.
    if (style.fontVariantNumeric !== 'normal') throw new Error(`logCountOffsets: the number uses ${style.fontVariantNumeric} figures, which a canvas cannot measure`);
    context.font = `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
    const metrics = context.measureText(text.data.trim());
    // The ink comes back in whole px, so it is measured twenty times larger: half a px is the limit here.
    context.font = `${style.fontStyle} ${style.fontWeight} ${parseFloat(style.fontSize) * 20}px ${style.fontFamily}`;
    const large = context.measureText(text.data.trim());
    const ink = { up: large.actualBoundingBoxAscent / 20, down: large.actualBoundingBoxDescent / 20, left: large.actualBoundingBoxLeft / 20, right: large.actualBoundingBoxRight / 20 };
    const range = document.createRange();
    range.selectNodeContents(text);
    const drawn = range.getClientRects()[0];
    // The text's box spans the font's ascent and descent around its baseline.
    const baseline = drawn.top + (drawn.height - (metrics.fontBoundingBoxAscent + metrics.fontBoundingBoxDescent)) / 2 + metrics.fontBoundingBoxAscent;
    const inkMiddleY = baseline - (ink.up - ink.down) / 2;
    const inkMiddleX = drawn.left + (ink.right - ink.left) / 2;

    return {
      label: term.textContent.trim(),
      number: text.data.trim(),
      labelAcross: round((label.left + label.right) / 2 - (left + right) / 2),
      labelTop: round(labelBox.top - rect.top),
      numberAcross: round(inkMiddleX - (left + right) / 2),
      numberDown: round(inkMiddleY - (labelBox.bottom + bottom) / 2),
    };
  });
}
