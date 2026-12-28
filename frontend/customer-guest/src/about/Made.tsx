import { useState, type CSSProperties } from 'react';
import { useLang } from '../lib/lang';

// Where each step can be seen on the box: the middle and the half sizes of a light, in hundredths of the wide photo.
const STEPS = [
  { ar: 'يُرسم', en: 'drawn', x: 28.6, y: 45, w: 23, h: 30, say: ['يرسم الحرفي النقش على الورق أولاً، ثم ينقله إلى الخشب.', 'The craftsman draws the pattern on paper first, then moves it onto the wood.'] },
  { ar: 'يُحفر', en: 'carved', x: 17.5, y: 55, w: 9.5, h: 13, say: ['يحفر الخشب بالإزميل على خطوط الرسم، ويترك مكاناً لكل صدفة.', 'A chisel follows the lines into the wood and leaves a place for every shell.'] },
  { ar: 'يُقصّ الصدف', en: 'the shell is cut', x: 28.6, y: 53, w: 6, h: 11, say: ['يُنشر الصدف ويُبرد قطعةً قطعة، حتى تأخذ كل قطعة شكل مكانها.', 'Shell is sawn and filed piece by piece, until each one has the shape of its place.'] },
  { ar: 'يُثبَّت', en: 'set in place', x: 28.8, y: 38.5, w: 8.5, h: 11, say: ['تُثبَّت القطع في الحفر واحدةً بعد أخرى.', 'The pieces are set into the carving, one after another.'] },
  { ar: 'يُصقل', en: 'polished', x: 27.6, y: 75, w: 22, h: 9, say: ['يُصقل السطح باليد على مراحل، حتى تستوي الصدفة مع الخشب.', 'The surface is polished by hand in stages, until shell and wood are level.'] },
] as const;

/** How a shell comes to sit in the wood. The sentence is the control: each verb lights its own work on the box. */
export function MadeByHand() {
  const { t, lang } = useLang();
  const [at, setAt] = useState<number | null>(null);
  // The word before a verb never stays alone at the end of a line.
  const joints = lang === 'ar' ? ['', 'ثم ', 'و', 'و', 'و'] : ['', 'then ', '', '', 'and '], ends = lang === 'ar' ? ['، ', '، ', '، ', '، ', '.'] : [', ', '; ', ', ', '', '.'];
  return (
    <section className="ab-made ground" aria-labelledby="ab-made">
      <div className="ab-made-photo">
        <picture>
          <source media="(min-width: 901px)" srcSet="/about/carved-wide.webp" width={1664} height={936} />
          <img src="/about/carved-tall.webp" width={860} height={896} loading="lazy" alt={t('صندوق خشب محفور بأوراق وأزهار ومطعّم بالصدف، على قماش من الكتان', 'A wooden box carved with leaves and flowers and inlaid with shell, on linen')} />
        </picture>
        <div className="ab-lights" aria-hidden="true">{STEPS.map((step, i) => <i key={step.en} data-on={at === i || undefined} style={{ '--x': step.x, '--y': step.y, '--w': step.w, '--h': step.h } as CSSProperties} />)}</div>
      </div>
      <div className="ab-made-words">
        <h2 id="ab-made">{t('كيف تستقرّ الصدفة في الخشب؟', 'How does a shell come to sit in wood?')}</h2>
        <p className="ab-verbs">{t('النقش ', 'The pattern is ')}{STEPS.map((step, i) => <span key={step.en}><span>{joints[i]}<button aria-pressed={at === i} onClick={() => setAt((now) => (now === i ? null : i))}>{lang === 'ar' ? step.ar : step.en}</button>{ends[i].trim()}</span>{' '}</span>)}</p>
        <p className="ab-say" aria-live="polite">{at === null ? t('اضغط على كلمة تحتها خط، فترى مكانها على الصندوق.', 'Press an underlined word to see its place on the box.') : STEPS[at].say[lang === 'ar' ? 0 : 1]}</p>
      </div>
    </section>
  );
}
