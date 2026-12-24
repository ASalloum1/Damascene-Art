import { Coffee, Minus } from 'lucide-react';
import { useState, type CSSProperties } from 'react';
import type { Piece } from '../lib/api';
import { counted, CUPS } from '../lib/count';
import { passFocus } from '../lib/focus';
import { useLang } from '../lib/lang';
import { PieceLine } from '../parts/PieceLine';

// The question: how many cups does it carry? The cups are the two of the same photo, so they keep the photo's scale.
// Places are percentages of the tall photo; on a wide screen the same table is turned a quarter, with bare wood beside it.
const PLACES = [[49.02, 50.86], [39.23, 52.49], [58.81, 49.22], [46.99, 43.1], [51.05, 58.62], [37.2, 44.73], [56.78, 41.46], [41.26, 60.25], [60.83, 56.98], [44.96, 35.34], [53.07, 66.38], [35.17, 36.97], [54.75, 33.7], [43.28, 68.02], [62.86, 64.74]];
const POT = [84.8, 78.6];
const turned = ([x, y]: number[]) => [((560 + y * 14) / 1960) * 100, 100 - x];
const spot = (tall: number[]) => {
  const wide = turned(tall), potWide = turned(POT);
  return { '--x': tall[0], '--y': tall[1], '--dx': POT[0] - tall[0], '--dy': POT[1] - tall[1], '--wx': wide[0], '--wy': wide[1], '--wdx': potWide[0] - wide[0], '--wdy': potWide[1] - wide[1] } as CSSProperties;
};

export function Tray({ piece, heading: H = 'h2' }: { piece: Piece; heading?: 'h2' | 'h3' }) {
  const { t, lang } = useLang();
  const [cups, setCups] = useState<number[]>([]);
  const full = cups.length === PLACES.length;
  const serve = () => setCups((now) => { const free = PLACES.findIndex((_, i) => !now.includes(i)); return free < 0 ? now : [...now, free]; });
  const lift = (place?: number) => setCups((now) => (place === undefined ? now.slice(0, -1) : now.filter((one) => one !== place)));

  return (
    <section className="tray">
      <div className="tray-table">
        <picture>
          <source media="(min-width: 901px)" srcSet="/tray/table-wide.webp" width={1960} height={1120} />
          <img src="/tray/table-tall.webp" width={1120} height={1400} loading="lazy" alt={t('صينية خشب مثمّنة على طاولة، بجانبها دلّة قهوة وتمر', 'An octagonal wooden tray on a table, with a coffee pot and dates beside it')} />
        </picture>
        {cups.map((place) => (
          <button key={place} className="cup" style={spot(PLACES[place])} onClick={(event) => { passFocus(event, '.cup, .tray-verbs .solid'); lift(place); }} aria-label={t('ارفع هذا الفنجان', 'Take this cup off')}><img src={`/tray/cup-${(place % 2) + 1}.webp`} alt="" /></button>
        ))}
        <button className="pot" style={spot(POT)} onClick={serve} disabled={full} tabIndex={-1} aria-hidden="true" />
      </div>
      <div className="tray-words">
        <H>{t('كم فنجاناً تحمل؟', 'How many cups will it carry?')}</H>
        <p>{t('صُبّ القهوة، ويأخذ كل فنجان مكانه على الصينية.', 'Pour the coffee, and each cup takes its place on the tray.')}</p>
        <div className="tray-verbs">
          <button className="solid" onClick={serve} disabled={full}><Coffee aria-hidden /> {t('صُبّ فنجاناً', 'Pour a cup')}</button>
          <button className="round" onClick={() => lift()} disabled={!cups.length} aria-label={t('ارفع آخر فنجان', 'Take the last cup off')}><Minus aria-hidden /></button>
        </div>
        <p className="tray-said" aria-live="polite">
          {!cups.length ? t('الصينية فارغة.', 'The tray is empty.') : full ? t(`امتلأت: ${counted(cups.length, lang, CUPS, ['cup', 'cups'])}.`, `It is full: ${counted(cups.length, lang, CUPS, ['cup', 'cups'])}.`) : t(`عليها ${counted(cups.length, lang, CUPS, ['cup', 'cups'])}.`, `It carries ${counted(cups.length, lang, CUPS, ['cup', 'cups'])}.`)}
          {cups.length > 0 && <button className="link" onClick={(event) => { passFocus(event, '.tray-verbs .solid'); setCups([]); }}>{t('أفرغ الصينية', 'Empty the tray')}</button>}
        </p>
        <p className="fine">{t('القياس تقريبي، من فناجين الصورة نفسها.', 'The scale is approximate, from the cups in the photo itself.')}</p>
        <PieceLine piece={piece} />
      </div>
    </section>
  );
}
