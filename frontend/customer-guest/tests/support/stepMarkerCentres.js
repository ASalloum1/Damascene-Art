// The custom-order form's step markers (#245): how far each marker's content sits from the
// middle of its circle, in px (positive: below). A digit is measured by its drawn ink, from
// the font's own metrics: its baseline (the text's line box top plus the font's ascent) less
// half the digit's ink height. The done step's ✓ is measured by its drawn path. Runs in the page.
export function stepMarkerOffsets() {
  const round = (n) => Math.round(n * 100) / 100;
  const context = document.createElement('canvas').getContext('2d');
  return Array.from(document.querySelectorAll('nav li[data-state]')).map((step) => {
    const marker = step.querySelector('[class*="stepMarker"]');
    const circle = marker.getBoundingClientRect();
    const middle = circle.top + circle.height / 2;
    const state = step.getAttribute('data-state');
    const svg = marker.querySelector('svg');
    if (svg) {
      const parts = [...svg.querySelectorAll('path, polyline, line')].map((p) => p.getBoundingClientRect());
      const top = Math.min(...parts.map((r) => r.top));
      const bottom = Math.max(...parts.map((r) => r.bottom));
      return { state, content: '✓', offset: round((top + bottom) / 2 - middle) };
    }
    const walker = document.createTreeWalker(marker, NodeFilter.SHOW_TEXT, { acceptNode: (n) => (n.data.trim() ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP) });
    const text = walker.nextNode();
    const style = getComputedStyle(text.parentElement);
    context.font = `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
    const metrics = context.measureText(text.data.trim());
    const range = document.createRange();
    range.selectNodeContents(text);
    const box = range.getClientRects()[0];
    // The text's box spans the font's ascent and descent around its baseline.
    const baseline = box.top + (box.height - (metrics.fontBoundingBoxAscent + metrics.fontBoundingBoxDescent)) / 2 + metrics.fontBoundingBoxAscent;
    const inkMiddle = baseline - (metrics.actualBoundingBoxAscent - metrics.actualBoundingBoxDescent) / 2;
    return { state, content: text.data.trim(), offset: round(inkMiddle - middle) };
  });
}
