/** What lies under the finger, larger and beside it. `seen` is the place on the photo, `at` where it stands in the box, both as parts of its width and height; `by` is how close the photo already is. */
export function Loupe({ url, seen: [x, y], at: [left, top], by = 1 }: { url: string; seen: [number, number]; at: [number, number]; by?: number }) {
  return (
    <span className="rp-loupe" aria-hidden="true" data-under={top < 0.35 || undefined} style={{ '--big': `${900 * by}px`, left: `clamp(70px, ${left * 100}%, calc(100% - 70px))`, top: `${top * 100}%` } as object}>
      <img src={url} alt="" draggable={false} style={{ left: `calc(50% - ${x * 100} * var(--big) / 100)`, top: `calc(50% - ${y * 100} * var(--big) / var(--ratio) / 100)` }} />
    </span>
  );
}
