import { ChevronDown, MessageCircle, Phone } from 'lucide-react';
import { useId, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { countWords } from '@shared/countWords.mjs';
import { waysToReach } from '../contact/ways';
import { useLang } from '../lib/lang';
import { BillHead } from '../parts/BillHead';
import { Trouble } from '../parts/Trouble';
import { Money } from '../lib/money';
import type { ToOrder } from '../orders/checkoutFacts';
import { Linked } from '../orders/limits';
import type { useCheckout } from '../orders/useCheckout';

type All = ReturnType<typeof useCheckout>;
/** The bill of the cart. On a phone the sum is one line before the steps, and a press opens the rest. With `last` the order is confirmed in it, where the cart had its button. */
export function Bill({ facts: { units, before, discount, total }, terms: { courier, payment, abroad }, last }: { facts: ToOrder; terms: All['terms']; last: ReactNode }) {
  const { t, lang } = useLang();
  const [open, setOpen] = useState(false), rest = useId(), many = countWords('product', units, lang);
  return (
    <aside className="bill by-bill" aria-label={t('الحساب', 'The bill')} data-last={Boolean(last) || undefined} data-open={open || undefined}>
      {!last && <button type="button" className="by-sum" aria-expanded={open} aria-controls={rest} onClick={() => setOpen(!open)}><span>{t('المجموع', 'Total')} <strong><Money amount={total} /></strong></span><span>{open ? t('أخفِ الحساب', 'Hide the bill') : t('اعرض الحساب', 'Show the bill')} <ChevronDown aria-hidden /></span></button>}
      <div id={rest} className="bill-in">
        <BillHead />
        <dl>
          <div><dt>{many}</dt><dd><Money amount={before ?? total} /></dd></div>
          {discount !== null && <div><dt>{t('الخصم', 'Discount')}</dt><dd><Money amount={-discount} /></dd></div>}
          <div className="bill-total"><dt>{t('المجموع', 'Total')}</dt><dd><Money amount={total} /></dd></div>
        </dl>
        {payment && <p><strong>{payment.name}:</strong> {t('لا تدفع شيئاً الآن.', 'You pay nothing now.')} {payment.how}</p>}
        <p>{abroad ?? (courier && t('أجرة التوصيل غير محسوبة هنا: تدفعها للمندوب عند الاستلام، ولا نعرف مبلغها قبل ذلك.', 'Delivery is not included here: you pay the courier when your order arrives, and the amount is not known before.'))}</p>
        {last}
      </div>
    </aside>
  );
}

type ConfirmProps = Pick<All, 'newPrices' | 'stopped' | 'problem' | 'first' | 'ready' | 'confirming' | 'confirmLabel'> & { press: () => void };
/** Whatever stands in the way is said at the button, with somebody to ask. */
export function Confirm({ newPrices, stopped, problem, first, ready, confirming, confirmLabel, press }: ConfirmProps) {
  const { t, lang } = useLang();
  const { whatsapp, phone } = waysToReach(lang);
  return (
    <>
      {newPrices && <div className="by-prices"><p><strong>{newPrices.text}</strong></p><label className="tick"><input type="checkbox" {...newPrices.control} /><span>{newPrices.label}</span></label></div>}
      {stopped && (
        <Trouble>
          <p><strong>{stopped.title}</strong></p>
          <ul>{stopped.products.map(({ key, name, limit }) => <li key={key}><bdi>{name}</bdi>{limit && <>: {limit}</>}</li>)}</ul>
          {stopped.ways.map((way, at) => <p key={at}><Linked of={way} /></p>)}
          <Link className="link" to={stopped.toCart.to}>{stopped.toCart.text}</Link>
        </Trouble>
      )}
      {problem && <Trouble><p>{problem}</p></Trouble>}
      {(problem || stopped) && <p className="by-reach"><span>{t('أو اسألنا مباشرة:', 'Or ask us directly:')}</span> <a className="link" href={whatsapp.href} target="_blank" rel="noreferrer"><MessageCircle aria-hidden /> {t('على واتساب', 'on WhatsApp')}</a> <a className="link" href={phone.href}><Phone aria-hidden /> <bdi dir="ltr">{phone.text}</bdi></a></p>}
      {first && <p>{first}</p>}
      <button type="button" className="solid" onClick={press} aria-disabled={confirming || !ready || undefined}>{confirmLabel}</button>
    </>
  );
}
