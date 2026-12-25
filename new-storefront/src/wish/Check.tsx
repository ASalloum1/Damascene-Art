import type { CSSProperties } from 'react';
import { useLang } from '../lib/lang';
import { money } from '../lib/money';
import { Relief } from '../parts/Relief';
import { saidIn } from '../requests/names';
import type { Ordering } from '../requests/useCustomOrder';
import { REQUEST_COPY } from '../requests/words/request';
import { useAddress } from './Photo';
import { sizeOf } from './size';

/** Everything that was said, still on the wall. Each part leads back to where it was written. */
export function Check({ order: { form, kind, products, stepNames, goTo, busy } }: { order: Ordering }) {
  const { lang } = useLang();
  const words = REQUEST_COPY[lang], photo = useAddress(form.photo);
  if (!kind) return null;
  const said = saidIn(form, kind, lang), budget = said.find((one) => one.field === 'budget'), others = said.filter((one) => one.field !== 'budget' && one.field !== 'photo');
  const edit = (step: number) => <button type="button" className="link" onClick={() => goTo(step)} disabled={busy}>{words.editStep(stepNames[step])}</button>;
  return (
    <div className="wr-check">
      <section className="wr-said">
        <ul>{products.all.map((one) => (
          <li key={one.id} data-own={one.product ? true : undefined}>
            {one.product && <Relief src={one.product.images[0]} words={one.name} eager />}
            <div>
              {one.product && <h2><bdi>{one.name}</bdi></h2>}
              {one.wish && <p className="carved" dir="auto" style={{ '--root': sizeOf(one.wish) } as CSSProperties}>{one.wish}</p>}
              <p>{words.lineQuantity}: <bdi dir="ltr">{one.quantity}</bdi></p>
            </div>
          </li>
        ))}</ul>
        {edit(1)}
      </section>
      <section className="wr-rest">
        <div className="wr-sum"><h2>{words.budget}</h2>{budget?.amount ? <p><strong><bdi dir="ltr">{money(budget.amount)}</bdi></strong>{budget.text && <span>{budget.text}</span>}</p> : <p>{words.notProvided}</p>}</div>
        {others.length > 0 && <dl>{others.map((one) => <div key={one.field}><dt>{one.label}</dt><dd>{one.field === 'notes' ? <span dir="auto">{one.text}</span> : <bdi dir={one.field === 'phone' ? 'ltr' : undefined}>{one.text || words.notProvided}</bdi>}</dd></div>)}</dl>}
        <div className="wr-sent-photo"><h2>{words.photoLabel}</h2>{photo ? <Relief src={photo} shown={0.5} words={form.photo?.name} /> : <p>{words.notProvided}</p>}</div>
        {edit(2)}
      </section>
    </div>
  );
}
