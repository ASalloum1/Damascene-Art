import { useLang } from '../lib/lang';

type Point = [across: number, back: number, up: number];
// A small scene in space, seen from the side and a little from above, so the lid lies on the phone's screen the way the phone really sees it.
const TURN = 0.3, TILT = 0.7, SCALE = 84, MIDDLE = [180, 223];
const see = ([x, y, z]: Point) => {
  const across = x * Math.cos(TURN) - y * Math.sin(TURN), back = x * Math.sin(TURN) + y * Math.cos(TURN);
  return [MIDDLE[0] + across * SCALE, MIDDLE[1] - (back * Math.sin(TILT) + z * Math.cos(TILT)) * SCALE].map((n) => n.toFixed(1)).join();
};
const line = (...points: Point[]) => points.map(see).join(' ');
/** The four corners of something flat: half its length, half its depth, its height. */
const flat = (x: number, y: number, up: number): Point[] => [[-x, -y, up], [x, -y, up], [x, y, up], [-x, y, up]];

const LID = [1.55, 1.05], LOW = -0.45, HIGH = 0.45, SEAM = 0.12, PHONE = [0.98, 0.6], HAND = 2.6, SEEN = 0.33;
const lid = flat(LID[0], LID[1], HIGH), foot = flat(LID[0], LID[1], LOW), seam = flat(LID[0], LID[1], SEAM), screen = flat(PHONE[0] - 0.09, PHONE[1] - 0.07, HAND);
/** The corners of the camera's picture, each a short angle. */
const corners = flat(PHONE[0] - 0.19, PHONE[1] - 0.16, HAND).map(([x, y, z]) => line([x - Math.sign(x) * 0.16, y, z], [x, y, z], [x, y - Math.sign(y) * 0.12, z]));

/** How to photograph the box, as a drawing: the phone lies flat in the air above it, and the whole lid is on its screen. A plain box: nothing on it is a pattern of ours. */
export function FromAbove() {
  const { t } = useLang();
  return (
    <svg className="rp-above" viewBox="0 0 360 340" role="img" aria-label={t('رسم: هاتف ممدود فوق صندوق، وغطاء الصندوق كله ظاهر على شاشته', 'A drawing: a phone held flat above a box, with the whole lid of the box on its screen')}>
      <polygon className="rp-side" points={line(foot[0], foot[1], lid[1], lid[0])} />
      <polygon className="rp-side" data-dim="" points={line(foot[0], foot[3], lid[3], lid[0])} />
      <polyline points={line(seam[3], seam[0], seam[1])} />
      <polygon className="rp-lid" points={line(...lid)} />
      {lid.map((corner) => <line key={see(corner)} className="rp-sight" {...ends([0, 0, HAND], corner)} />)}
      {[0.07, 0.035, 0].map((under) => <polygon key={under} className="rp-phone" points={line(...flat(PHONE[0], PHONE[1], HAND - under))} />)}
      <polygon className="rp-glass" points={line(...screen)} />
      <polygon className="rp-lid" points={line(...flat(LID[0] * SEEN, LID[1] * SEEN, HAND))} />
      {corners.map((one) => <polyline key={one} className="rp-frame" points={one} />)}
    </svg>
  );
}
function ends(from: Point, to: Point) { const [x1, y1] = see(from).split(','), [x2, y2] = see(to).split(','); return { x1, y1, x2, y2 }; }
