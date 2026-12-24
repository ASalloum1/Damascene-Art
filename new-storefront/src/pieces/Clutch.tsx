import { ImagePlus, Undo2 } from 'lucide-react';
import { useRef, useState, type CSSProperties, type MouseEvent } from 'react';
import { passFocus } from '../lib/focus';
import { useLang } from '../lib/lang';
import type { Piece } from '../lib/api';
import { PieceLine } from '../parts/PieceLine';

// The question: does it suit my dress? The velvet in the photo is separated into light and shade, so it can take any
// colour. The clutch, the marble and the lamp are the photo itself.
const DRESSES = [
  { id: 'wine', ar: 'خمري', en: 'Wine', hex: '#7c1430' },
  { id: 'navy', ar: 'كحلي', en: 'Navy', hex: '#20327a' },
  { id: 'rose', ar: 'وردي', en: 'Rose', hex: '#d98c9b' },
  { id: 'ivory', ar: 'عاجي', en: 'Ivory', hex: '#efe4d2' },
  { id: 'silver', ar: 'فضي', en: 'Silver', hex: '#aab0bb' },
  { id: 'black', ar: 'أسود', en: 'Black', hex: '#1b1a1d' },
];

export function Clutch({ piece, heading = 'h2' }: { piece: Piece; heading?: 'h2' | 'h3' }) {
  const { t } = useLang();
  const [dress, setDress] = useState<{ hex: string; from: string } | null>(null);
  const [mine, setMine] = useState<string | null>(null);
  const [error, setError] = useState(false);
  const picker = useRef<HTMLInputElement>(null);
  const H = heading;

  const read = (file: File) => {
    const url = URL.createObjectURL(file), image = new Image();
    image.onload = () => { setError(false); setMine((old) => { if (old) URL.revokeObjectURL(old); return url; }); setDress({ hex: pick(image, 0.5, 0.5), from: 'mine' }); };
    image.onerror = () => { URL.revokeObjectURL(url); setError(true); };
    image.src = url;
  };
  const point = (event: MouseEvent<HTMLButtonElement>) => {
    const image = event.currentTarget.querySelector('img')!, box = image.getBoundingClientRect();
    // A key press has no position, so it reads the middle of the picture.
    const [x, y] = event.detail === 0 ? [0.5, 0.5] : [(event.clientX - box.left) / box.width, (event.clientY - box.top) / box.height];
    setDress({ hex: pick(image, x, y), from: 'mine' });
  };
  const known = DRESSES.find((one) => one.id === dress?.from);
  const said = !dress ? t('المخمل الأخضر كما في الصورة', 'The green velvet of the photo')
    : known ? t(`على فستان ${known.ar}`, `On a ${known.en.toLowerCase()} dress`)
      : dress.from === 'mine' ? t('على لون من صورتك', 'On a colour from your photo') : t('على اللون الذي اخترته', 'On the colour you chose');

  return (
    <section className="clutch" style={{ '--dress': dress?.hex ?? '#1c5a45' } as CSSProperties} data-dressed={dress ? true : undefined}>
      <div className="clutch-picture">
        <img src="/clutch/evening.webp" alt={t('شنتة خشب بأربع نجوم من الصدف أمام ستارة مخمل', 'A wooden clutch with four shell stars in front of a velvet curtain')} width={1120} height={1400} loading="lazy" />
        <div className="clutch-velvet" aria-hidden="true"><span /><img src="/clutch/velvet.webp" alt="" width={1120} height={1400} loading="lazy" /></div>
      </div>
      <div className="clutch-words">
        <H>{t('هل تليق بفستاني؟', 'Will it suit my dress?')}</H>
        <p>{t('اختر لون فستانك، ويأخذه المخمل خلفها.', 'Choose the colour of your dress, and the velvet behind it takes it on.')}</p>
        <div className="dresses" role="group" aria-label={t('لون الفستان', 'Dress colour')}>
          {DRESSES.map((one) => (
            <button key={one.id} aria-pressed={dress?.from === one.id} onClick={() => setDress({ hex: one.hex, from: one.id })}>
              <i style={{ background: one.hex }} /><span>{t(one.ar, one.en)}</span>
            </button>
          ))}
          <label className="dress-any"><i style={{ background: dress?.from === 'any' ? dress.hex : undefined }} data-empty={dress?.from !== 'any' || undefined} /><span>{t('لون آخر', 'Another')}</span>
            <input type="color" value={dress?.hex ?? '#6a4a8c'} onChange={(event) => setDress({ hex: event.target.value, from: 'any' })} />
          </label>
        </div>
        <div className="dress-mine">
          {mine && <button className="dress-photo" onClick={point} aria-label={t('المس اللون في صورة فستانك', 'Touch the colour in the photo of your dress')}><img src={mine} alt="" /></button>}
          <div>
            <button className="quiet" onClick={() => picker.current?.click()}><ImagePlus aria-hidden /> {mine ? t('صورة أخرى', 'Another photo') : t('من صورة فستاني', 'From a photo of my dress')}</button>
            <input ref={picker} type="file" accept="image/*" hidden onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ''; if (file) read(file); }} />
            <p className="fine" role={error ? 'alert' : undefined}>{error ? t('لم نتمكن من فتح هذه الصورة. جرّب صورة أخرى.', 'This picture could not be opened. Try another one.') : mine ? t('المس اللون الذي تريده في الصورة.', 'Touch the colour you want in the photo.') : t('تبقى الصورة على جهازك.', 'The photo stays on your device.')}</p>
          </div>
        </div>
        <p className="clutch-said" aria-live="polite">{said} {dress && <button className="link" onClick={(event) => { passFocus(event, '.dresses button'); setDress(null); }}><Undo2 aria-hidden /> {t('أعد المخمل الأخضر', 'Back to the green velvet')}</button>}</p>
        <PieceLine piece={piece} />
      </div>
    </section>
  );
}

/** The average colour of a small patch, so one bright thread does not decide. */
function pick(image: HTMLImageElement, x: number, y: number) {
  const canvas = document.createElement('canvas'), w = 60, h = Math.max(1, Math.round((60 * image.naturalHeight) / image.naturalWidth));
  canvas.width = w; canvas.height = h;
  const ink = canvas.getContext('2d', { willReadFrequently: true })!;
  ink.drawImage(image, 0, 0, w, h);
  const cx = Math.min(w - 3, Math.max(0, Math.round(x * w) - 1)), cy = Math.min(h - 3, Math.max(0, Math.round(y * h) - 1));
  const px = ink.getImageData(cx, cy, 3, 3).data;
  const sum = [0, 0, 0];
  for (let i = 0; i < px.length; i += 4) for (let k = 0; k < 3; k += 1) sum[k] += px[i + k];
  return `#${sum.map((v) => Math.round(v / 9).toString(16).padStart(2, '0')).join('')}`;
}
