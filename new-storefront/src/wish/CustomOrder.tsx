import { useState } from 'react';
import { useLang } from '../lib/lang';
import { usePageSurface, useSurface } from '../lib/surface';
import type { Shown } from '../my-orders/Pieces';
import { Help } from '../parts/Help';
import { useCustomOrder, useRequestAddress } from '../requests/useCustomOrder';
import { REQUEST_COPY } from '../requests/words/request';
import '../styles/wish.css';
import { Budget } from './Budget';
import { Check } from './Check';
import { Choose } from './Choose';
import { Kinds } from './Kinds';
import { Organization } from './Organization';
import { Sent } from './Sent';
import { Wall } from './Wall';

export function CustomOrder() {
  const { customer, search } = useRequestAddress();
  return customer !== null && <div className="easy"><Request key={search} customer={customer} search={search} /><Help /></div>;
}

/** The customer writes the wish on the wall itself. What was written stays there, carved, until it is sent and takes its first ink. */
function Request({ customer, search }: { customer: number; search: string }) {
  const { t, lang } = useLang();
  const { title, formProps, ...order } = useCustomOrder(customer, search);
  const { step, last, wholesale, products, busy, trouble } = order, words = REQUEST_COPY[lang];
  const [said, keep] = useState<Shown[]>([]); // what is sent, for the page after it
  usePageSurface(useSurface(step > 0 ? products.all.find((one) => one.product)?.product?.images[0] : undefined));

  if (order.sent) return <Sent sent={order.sent} said={said} title={title} again={order.startAgain} />;
  if (step === 0) return <form {...formProps} className="wr"><Kinds title={title} choose={order} /></form>;
  const questions = wholesale
    ? [t('ماذا تحتاج؟', 'What do you need?'), t('لمن الطلب، وأين نسلّمه؟', 'Who is it for, and where do we deliver?'), t('ما ميزانيتك تقريباً؟', 'About how much would you spend?')]
    : [t('ماذا نصنع لك؟', 'What shall we make for you?'), t('ما ميزانيتك تقريباً؟', 'About how much would you spend?')];
  return (
    <form {...formProps} className="wr" data-step={step}
      onSubmit={(event) => { if (step === last) keep(products.all.map((one) => ({ key: one.id, name: one.name ?? '', picture: one.product?.images[0] ?? null, wish: one.wish }))); formProps.onSubmit(event); }}>
      <header className="wr-head">
        <p>{wholesale ? words.wholesaleName : words.customName}{t('، ', ', ')}{words.stepOf(step + 1, last + 1)}</p>
        <h1 ref={title} tabIndex={-1}>{questions[step - 1] ?? t('راجع طلبك ثم أرسله', 'Check your request, then send it')}</h1>
        {wholesale && step === 1 && <p>{words.wholesaleMinNote(2)}</p>}
      </header>
      {step === 1 && <Wall products={products} wholesale={wholesale} busy={busy} missing={order.missing} />}
      {wholesale && step === 2 && <Organization order={order} />}
      {step === last - 1 && step > 1 && <Budget order={order} />}
      {step === last && <Check order={order} />}
      {trouble && <p className="trouble wr-trouble" role="alert">{trouble}</p>}
      {step === last && <p className="wr-after">{words.sendAsAccount} {t('لا تدفع شيئاً الآن.', 'You pay nothing now.')}</p>}
      <div className="wr-do">
        <button className="solid" aria-disabled={busy || undefined}>{step < last ? `${words.next}: ${order.stepNames[step + 1]}` : busy ? words.sending : wholesale ? words.sendWholesale : words.sendCustom}</button>
        <button type="button" className="outline" onClick={() => order.goTo(step - 1)} disabled={busy}>{words.back}</button>
      </div>
      {products.choosing && <Choose {...products.choosing} />}
    </form>
  );
}
