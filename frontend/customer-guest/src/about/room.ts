import { calm } from '../lib/near';

// The outline of the vase in its picture (public/vase/vase.webp), in hundredths of its width and height. assets/vase.py prints it.
const OUTLINE = [
  [12.2, 1.7], [17.5, 1.5], [25, 2], [26.6, 2.7], [29.9, 7.4], [30.7, 2], [32.7, 0.8], [41.1, 0.8], [42.2, 1.4], [48, 9.8], [53.6, 2.8], [64.8, 2.8], [67.7, 1.3], [79, 1.2], [84.5, 3.1], [91.1, 3.3],
  [89.2, 15.6], [89, 24.5], [90.7, 32.6], [98, 52.4], [99, 60.1], [98.6, 66.5], [96.3, 75.4], [92.2, 82.6], [86.2, 89], [79, 95.4], [66.5, 98.2], [51.8, 99.1], [38, 99], [25.5, 97.7], [20.1, 95.8],
  [16.4, 91.5], [11.3, 87.2], [7.7, 83.1], [4.7, 77.4], [2.4, 71], [1.4, 65.2], [1.1, 58.2], [3.8, 44.8], [6.9, 37.7], [11.4, 29.5], [13.7, 18.1],
];
const TALL = 782 / 548; // the picture's height for its width

type Place = { x: number; y: number };
export type Room = { grab: () => void; drag: (dx: number, dy: number) => void; drop: () => void; step: (dx: number, dy: number) => void; next: () => void; fit: () => void; resize: () => void; stop: () => void };

const APART = 48; // between two columns of text that stand next to each other

/**
 * The words make room for the vase. Every column of the text (`data-words`) begins with an empty float (`data-gap`) that
 * takes the outline of the vase as its shape, so the browser itself lays the lines around it. The vase stands between the
 * two halves of the heading and the two columns, or on one side of both. Places are measured from the left top corner of `room`.
 */
export function openRoom(room: HTMLElement, vase: HTMLElement): Room {
  const halves = [...room.querySelectorAll<HTMLElement>('[data-half]')], text = room.querySelector<HTMLElement>('[data-columns]')!;
  const parts = [room, ...room.querySelectorAll<HTMLElement>('[data-words]')].map((node) => ({ node, gap: node.querySelector<HTMLElement>(':scope > [data-gap]')! }));
  const place: Place = { x: 0, y: 0 };
  let wide = 0, tall = 0, width = 0, away = 0, least = 0, phone = false, rtl = false, moved = false, frame = 0, from: Place = place;
  let textTop = 0, line = 0, space = 0, sizes = [0, 0];

  /** Room before the vase, counted from the side where reading starts, and the way back. */
  const before = (x: number) => (rtl ? width - x - wide : x);
  const both = () => sizes[0] + space + sizes[1];
  const side = (x: number) => {
    const p = before(x), q = width - p - wide;
    return p - away > sizes[0] * 0.6 && q - away > sizes[1] * 0.6 ? 'between' : p > q ? 'after' : 'ahead';
  };

  const shape = (gap: HTMLElement, left: number, top: number, room: number) => {
    const a = place.x - away - left, b = place.x + wide + away - left, bottom = place.y + tall + away - top;
    if (b <= 0 || a >= room || bottom <= 0) { gap.style.height = '0'; gap.style.shapeOutside = 'none'; return; }
    const right = a > room - b; // the words keep the wider side
    gap.style.float = right ? 'right' : 'left';
    gap.style.height = `${Math.round(bottom)}px`;
    // Too narrow for a line of words: they go on under the vase.
    const points = Math.max(a, room - b) < least ? [[0, place.y - top], [room, place.y - top], [room, bottom], [0, bottom]]
      : OUTLINE.map(([x, y]) => {
        const px = (x / 100) * wide, py = (y / 100) * tall, dx = px - wide / 2, dy = py - tall / 2, far = away / Math.hypot(dx, dy);
        return [place.x + px + dx * far - left, place.y + py + dy * far - top];
      });
    gap.style.shapeOutside = `polygon(${points.map(([x, y]) => `${x.toFixed(1)}px ${y.toFixed(1)}px`).join(',')})`;
  };

  const arrange = () => {
    vase.style.transform = `translate3d(${place.x.toFixed(1)}px, ${place.y.toFixed(1)}px, 0)`;
    if (phone) { shape(parts[0].gap, 0, 0, width); return; }
    const p = before(place.x), end = p + wide + away, now = side(place.x), middle = p + wide / 2;
    // Where the first column ends and the second one begins.
    const [one, two] = now === 'between' ? [middle, middle] : now === 'after' ? [(p - away - APART) / 2, (p - away + APART) / 2] : [(end + width - APART) / 2, (end + width + APART) / 2];
    text.style.gridTemplateColumns = `${one.toFixed(1)}px ${(width - two).toFixed(1)}px`;
    shape(parts[1].gap, rtl ? width - one : 0, textTop, one);
    shape(parts[2].gap, rtl ? 0 : two, textTop, width - two);
    // The heading steps aside when the vase stands in its line.
    const rest = [0, sizes[0] + space], met = place.y < line;
    const first = !met ? 0 : now === 'between' ? Math.min(0, p - away - sizes[0]) : now === 'after' ? Math.min(0, p - away - both()) : end;
    const second = met && now === 'between' ? end : first + rest[1];
    [first, second].forEach((at, i) => { halves[i].style.transform = `translateX(${Math.round((at - rest[i]) * (rtl ? -1 : 1))}px)`; });
  };

  const limit = (at: Place): Place => {
    const over = phone ? wide * 0.44 : 0; // on a phone the vase stands half out of the screen
    return { x: Math.min(width - wide + over, Math.max(-over, at.x)), y: phone ? 26 : Math.min(Math.max(0, room.clientHeight - tall), Math.max(0, at.y)) };
  };
  const stops = (): number[] => {
    const edges = [0, width - wide];
    if (phone) return rtl ? [-wide * 0.44, width - wide * 0.56] : [width - wide * 0.56, -wide * 0.44];
    return [settle((width - wide) / 2), ...(rtl ? edges : edges.reverse())];
  };
  /** The nearest place where the heading has its room. */
  function settle(x: number): number {
    if (phone) { const [a, b] = stops(); return Math.abs(x - a) < Math.abs(x - b) ? a : b; }
    const now = side(x), last = width - wide;
    let p = before(x);
    if (now === 'between') { const low = sizes[0] + away, high = last - away - sizes[1]; p = low > high ? (low + high) / 2 : Math.min(high, Math.max(low, p)); }
    else p = now === 'after' ? Math.min(last, Math.max(p, both() + away)) : Math.max(0, Math.min(p, last - away - both()));
    return before(p); // the same sum gives the way back
  }
  const go = (at: Place) => {
    cancelAnimationFrame(frame);
    const to = limit(at), begin = { ...place }, started = performance.now(), time = 460;
    if (calm()) { Object.assign(place, to); arrange(); return; }
    const move = (now: number) => {
      const part = Math.min(1, (now - started) / time), eased = 1 - (1 - part) ** 4;
      place.x = begin.x + (to.x - begin.x) * eased; place.y = begin.y + (to.y - begin.y) * eased;
      arrange();
      if (part < 1) frame = requestAnimationFrame(move);
    };
    frame = requestAnimationFrame(move);
  };

  const fit = () => {
    cancelAnimationFrame(frame);
    const style = getComputedStyle(room), old = width;
    rtl = style.direction === 'rtl';
    phone = style.getPropertyValue('--one').trim() === '1';
    wide = vase.offsetWidth; tall = wide * TALL; width = room.clientWidth;
    least = phone ? 128 : 200; away = phone ? 14 : 28;
    if (phone) { text.style.gridTemplateColumns = ''; for (const half of halves) half.style.transform = ''; for (const { gap } of parts.slice(1)) gap.style.height = '0'; }
    else {
      // The whole heading fits beside the vase, in one line.
      const now = parseFloat(getComputedStyle(halves[0]).fontSize), each = halves.reduce((sum, half) => sum + half.offsetWidth, 0) / now + 0.24;
      room.style.setProperty('--fit', `${((width - wide - away * 2 - 4) / each).toFixed(1)}px`);
      space = parseFloat(getComputedStyle(halves[0]).fontSize) * 0.24; sizes = halves.map((half) => half.offsetWidth);
      parts[0].gap.style.height = '0';
    }
    const { top } = room.getBoundingClientRect();
    textTop = text.getBoundingClientRect().top - top; line = halves[0].getBoundingClientRect().bottom - top;
    if (!moved || !old) Object.assign(place, limit({ x: stops()[0], y: 0 }));
    else Object.assign(place, limit({ x: settle((place.x * width) / old), y: place.y }));
    arrange();
  };
  return {
    fit,
    resize: () => { if (room.clientWidth !== width) fit(); },
    grab: () => { cancelAnimationFrame(frame); moved = true; from = { ...place }; },
    drag: (dx, dy) => { Object.assign(place, limit({ x: from.x + dx, y: from.y + dy })); arrange(); },
    drop: () => go({ x: settle(place.x), y: place.y }),
    step: (dx, dy) => {
      moved = true;
      const all = [...stops()].sort((a, b) => a - b), next = dx < 0 ? all.filter((x) => x < place.x - 8).at(-1) : dx > 0 ? all.find((x) => x > place.x + 8) : undefined;
      go({ x: next ?? place.x, y: place.y + dy });
    },
    next: () => { moved = true; const all = stops(), now = all.findIndex((x) => Math.abs(x - place.x) < 40); go({ x: all[(now + 1) % all.length], y: place.y }); },
    stop: () => cancelAnimationFrame(frame),
  };
}
