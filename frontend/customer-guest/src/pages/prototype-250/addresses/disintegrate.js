// The «عناويني» B delete effect (#250 prototype): the card breaks into fragments that
// drift away in reading order, then the caller removes it. Each fragment is an inert
// copy of the card clipped to one cell, drawn in `layer` (an empty, aria-hidden element
// React never renders into), so the real card can hide at once. With reduced motion the
// card only fades.
const COLUMNS = 10;
const ROWS = 6;
const DURATION = 680;
const SWEEP = 520;

/** Resolves once the card is gone from view. */
export function disintegrate(card, layer, { rtl }) {
  if (!card || typeof card.animate !== 'function') return Promise.resolve();
  if (!layer || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    return card.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 160, fill: 'forwards' }).finished.catch(() => {});
  }

  const box = card.getBoundingClientRect();
  const origin = layer.getBoundingClientRect();
  const cellWidth = box.width / COLUMNS;
  const cellHeight = box.height / ROWS;
  const pieces = [];
  const animations = [];

  for (let row = 0; row < ROWS; row += 1) {
    for (let column = 0; column < COLUMNS; column += 1) {
      const piece = card.cloneNode(true);
      piece.removeAttribute('id');
      piece.querySelectorAll('[id]').forEach((node) => node.removeAttribute('id'));
      piece.setAttribute('inert', '');
      Object.assign(piece.style, {
        position: 'absolute',
        margin: '0',
        left: `${box.left - origin.left}px`,
        top: `${box.top - origin.top}px`,
        width: `${box.width}px`,
        height: `${box.height}px`,
        boxSizing: 'border-box',
        pointerEvents: 'none',
        clipPath: `inset(${row * cellHeight}px ${box.width - (column + 1) * cellWidth}px ${box.height - (row + 1) * cellHeight}px ${column * cellWidth}px)`,
        transformOrigin: `${(column + 0.5) * cellWidth}px ${(row + 0.5) * cellHeight}px`,
      });
      pieces.push(piece);

      // The sweep starts at the reading start (the right edge in Arabic) and the dust
      // drifts toward the reading end and up.
      const fromStart = rtl ? COLUMNS - 1 - column : column;
      const delay = (fromStart / (COLUMNS - 1)) * SWEEP + Math.random() * 140;
      const dx = (rtl ? -1 : 1) * (24 + Math.random() * 72);
      const dy = -(16 + Math.random() * 56);
      const turn = (Math.random() - 0.5) * 50;
      animations.push([piece, [
        { transform: 'none', opacity: 1, filter: 'blur(0)' },
        { transform: `translate(${dx}px, ${dy}px) rotate(${turn}deg) scale(0.55)`, opacity: 0, filter: 'blur(3px)' },
      ], { duration: DURATION, delay, easing: 'cubic-bezier(0.55, 0, 1, 0.45)', fill: 'both' }]);
    }
  }

  layer.append(...pieces);
  card.style.visibility = 'hidden';
  const finished = animations.map(([piece, frames, timing]) => piece.animate(frames, timing).finished);
  return Promise.allSettled(finished).then(() => {
    pieces.forEach((piece) => piece.remove());
  });
}
