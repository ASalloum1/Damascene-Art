import type { ReactNode } from 'react';
import { useLang } from '../lib/lang';
import { Money } from '../lib/money';
import { photoProps } from '../lib/picture';
import { saidIn } from '../requests/names';
import type { Ordering } from '../requests/useCustomOrder';
import { REQUEST_COPY } from '../requests/words/request';
import { useAddress } from '../lib/file';

const BUDGET_STEP = new Set(['budget', 'customizations', 'notes', 'photo']);
/** Everything that was said, one row for each thing. Each row leads back to where it was written. */
export function Check({ order: { form, kind, products, last, goTo, busy, photoFrom, attached, pictureComing } }: { order: Ordering }) {
  const { t, lang } = useLang();
  const words = REQUEST_COPY[lang], own = useAddress(form.photo), photo = own ?? attached?.address, alone = products.all.length === 1;
  if (!kind) return null;
  // A picture that was made for the customer has no name that they know. While another one is made, this one is still the photo.
  const says = attached ? words.fromWish : photoFrom === 'room' ? words.fromScene : null, note = pictureComing ? words.pictureNewer : attached?.older && words.pictureOlder;
  const row = (key: string, name: string, step: number, said: ReactNode) => (
    <div key={key}><dt>{name}</dt><dd>{said}</dd><dd className="wr-edit"><button type="button" className="link" onClick={() => goTo(step)} disabled={busy} aria-label={words.editStep(name)}>{t('تعديل', 'Edit')}</button></dd></div>
  );
  return (
    <dl className="wr-check">
      {products.all.map((one) => row(one.id, alone ? words.lineProduct : words.lineLabel(one.number), 1, <>
        {one.product && <span className="wr-check-own">{one.product.images[0] && <img {...photoProps(one.product.images[0], '56px')} alt="" width={112} height={140} />}<bdi>{one.name}</bdi></span>}
        {one.wish && <span className="wr-check-wish" dir="auto">{one.wish}</span>}
        {!alone && <span className="wr-check-count">{words.lineQuantity}: <bdi dir="ltr">{one.quantity}</bdi></span>}
      </>))}
      {alone && row('quantity', words.lineQuantity, 1, <bdi dir="ltr">{products.all[0].quantity}</bdi>)}
      {saidIn(form, kind, lang).map(({ field, label, amount, text }) => row(field, label, BUDGET_STEP.has(field) ? last - 1 : 2,
        field === 'photo' ? photo ? <span className="wr-check-own"><img src={photo} alt="" width={112} height={140} /><span>{says ?? <bdi>{text}</bdi>}{note && <small>{note}</small>}</span></span> : pictureComing ? words.pictureNotYet : t('لم تُضف', 'None')
          : amount ? <><Money amount={amount} />{text && <> {text}</>}</>
            : field === 'notes' ? <span className="wr-check-wish" dir="auto">{text}</span> : <bdi dir={field === 'phone' ? 'ltr' : undefined}>{text || words.notProvided}</bdi>))}
    </dl>
  );
}
