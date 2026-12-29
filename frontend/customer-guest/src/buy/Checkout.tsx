import { focusFirstInvalid } from '@shared/focusFirstInvalid.mjs';
import { ArrowDown } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode, type RefObject, type SyntheticEvent } from 'react';
import { Link } from 'react-router';
import { KEPT_WORDS } from '../account/words/guest';
import { useLang } from '../lib/lang';
import { Money } from '../lib/money';
import type { ToOrder } from '../orders/checkoutFacts';
import { CHECKOUT, CHECKOUT_TROUBLES } from '../orders/checkoutWords';
import { PERSON_FIELDS, useCheckout } from '../orders/useCheckout';
import { Field, Words } from '../parts/Field';
import { Help } from '../parts/Help';
import { Failed } from '../parts/States';
import { useStepHistory } from '../requests/useStepHistory';
import '../styles/buy.css';
import '../styles/orders.css';
import '../styles/relief.css'; // .carved
import { Bill, Confirm } from './Bill';
import { Lines } from './Lines';
import { Where } from './Where';

/** The cart goes on: the same lines, the same bill in the same place. One thing is asked at a time, and what is answered stands above it as a sentence. */
export function Checkout() {
  const { t, lang } = useLang();
  // Once the order is placed, the steps leave the history: Back leads to the cart, not into a form for an empty one.
  const rewindRef = useRef<Rewind>(null), leave = () => new Promise<void>((done) => { if (rewindRef.current) rewindRef.current(done); else done(); });
  const { state, maybePlaced, form, kept, person, note, address, terms, order, newPrices, stopped, problem, first, ready, confirm, confirming, confirmLabel } = useCheckout(leave);
  const words = CHECKOUT[lang], waits = order.state === 'loading' || address.state === 'loading' || person.state === 'loading';
  useEffect(() => { void import('./Placed'); }, []);
  if (state === 'empty') {
    return (
      <Page>
        <div className="notice" role={maybePlaced ? 'alert' : undefined}><div className="notice-words"><p>{maybePlaced ? words.maybePlaced : <><strong>{words.empty}.</strong> {words.emptyHow}</>}</p></div>
          {maybePlaced ? <Link className="solid" to="/orders">{t('افتح طلباتي', 'Open my orders')}</Link> : <Link className="solid" to="/shop">{t('تسوّق المنتجات', 'Shop the products')}</Link>}</div>
      </Page>
    );
  }
  if (order.state === 'failed') return <Page><Failed onRetry={order.retry}><strong>{words.orderFailed}.</strong></Failed></Page>;
  if (address.state === 'failed') return <Page><Failed onRetry={address.retry}><strong>{words.addressesFailed}.</strong> {t('نحتاج إليها لنعرف أين نوصل طلبك.', 'We need them to know where your order goes.')}</Failed></Page>;
  if (waits || !order.facts) return <Page><p className="notice" role="status" aria-busy="true">{t('تصل سلتك وعناوينك…', 'Your cart and your addresses are on their way…')}</p></Page>;
  return (
    <Page>
      <div ref={form}>
        <Steps person={person} note={note} address={address} kept={kept} facts={order.facts} terms={terms} rewindRef={rewindRef} confirm={confirm} button={{ newPrices, stopped, problem, first, ready, confirming, confirmLabel }} />
      </div>
    </Page>
  );
}

const Page = ({ children }: { children: ReactNode }) => { const { t } = useLang(); return <div className="easy"><div className="cart by"><h1>{t('إتمام الطلب', 'Checkout')}</h1>{children}</div><Help>{t('اسألنا عن الدفع أو التوصيل، أو اطلب بمساعدتنا.', 'Ask us about paying or delivery, or order with our help.')}</Help></div>; };

type All = ReturnType<typeof useCheckout>;
type Rewind = ((then: () => void) => void) | null;
type StepsProps = Pick<All, 'person' | 'note' | 'address' | 'kept' | 'terms' | 'confirm'> & { facts: ToOrder; rewindRef: RefObject<Rewind>; button: Pick<All, 'newPrices' | 'stopped' | 'problem' | 'first' | 'ready' | 'confirming' | 'confirmLabel'> };

/** Where, who, and the look over it all. Somebody whose address and phone we know has only the last one before them. */
function Steps({ person, note, address, kept, facts, terms, button, rewindRef, confirm }: StepsProps) {
  const { t, lang } = useLang();
  const box = useRef<HTMLOListElement>(null), head = useRef<HTMLHeadingElement>(null);
  const names = PERSON_FIELDS.map(person.field), named = names.every(({ value }) => value.trim()), chosen = address.saved.find(({ control }) => control.checked);
  const [step, setStep] = useState(() => (address.saved.length !== 1 || !chosen ? 1 : named ? 3 : 2)), [opened, setOpened] = useState(0), [missed, setMissed] = useState(false);
  const show = (to: number) => { setStep(to); setMissed(false); setOpened((n) => n + 1); return to; };
  // Back undoes the last move, whichever step it came from.
  const { push, restart } = useStepHistory(step, show);
  useEffect(() => { rewindRef.current = (then) => restart(1, then); return () => { rewindRef.current = null; }; }, [rewindRef, restart]);
  const open = (to: number) => { push(to); show(to); };

  // The step that opens is read from its beginning. Where something in it is wrong, the focus is there.
  useEffect(() => {
    if (!opened) return;
    head.current?.focus({ preventScroll: true });
    head.current?.scrollIntoView({ block: 'start', behavior: 'instant' });
    if (box.current?.querySelector('[aria-invalid="true"]')) focusFirstInvalid(box);
  }, [opened]);
  // The order was refused for something that was asked in an earlier step: that step opens.
  const press = async () => { const wrong = await confirm(); if (wrong) open(wrong === 'address' ? 1 : 2); };

  const here = async (event: SyntheticEvent) => {
    event.preventDefault();
    if (address.writing && !(await address.writing.save())) return;
    open(named ? 3 : 2);
  };
  const who = (event: SyntheticEvent) => { event.preventDefault(); if (named) { open(3); return; } setMissed(true); requestAnimationFrame(() => focusFirstInvalid(box)); };
  const toBill = () => { const bill = document.querySelector<HTMLElement>('.by-bill'); bill?.scrollIntoView({ block: 'end' }); bill?.querySelector<HTMLElement>('.bill-in > .solid')?.focus({ preventScroll: true }); };
  const { placeholder: noteExample, ...noteField } = note, [firstName, lastName, phone] = names;
  const change = (to: number, text: string) => <button type="button" className="link" onClick={() => open(to)}>{text}</button>;

  return (
    <div className="cart-in" data-step={step}>
      {step === 3 && <button type="button" className="by-sum by-down" onClick={toBill}><span>{t('المجموع', 'Total')} <strong><Money amount={facts.total} /></strong></span><span>{t('إلى التأكيد', 'Go to confirm')} <ArrowDown aria-hidden /></span></button>}
      <ol ref={box} className="by-steps">
        <li data-is={step === 1 ? 'now' : chosen ? 'done' : 'ahead'}>
          {step === 1 ? (
            <form className="by-step" onSubmit={here} noValidate>
              <h2 ref={head} tabIndex={-1}>{t('أين نوصل طلبك؟', 'Where does your order go?')}</h2>
              {kept && address.writing && <p>{KEPT_WORDS[lang]}</p>}
              <Where address={address} />
              {address.writing && address.saved.length === 0 && <p>{t('نحفظ هذا العنوان في حسابك، فلا تكتبه مرة أخرى.', 'We keep this address in your account, so you do not write it again.')}</p>}
              {terms.abroad && <p className="by-far">{terms.abroad}</p>}
              <button className="solid" ref={address.writing?.saveControl} aria-disabled={address.writing?.saving || undefined}>{address.writing ? (address.writing.saving ? address.writing.saveLabel : t('احفظ العنوان وتابع', 'Save the address and continue')) : t('أوصلوه إلى هذا العنوان', 'Deliver to this address')}</button>
            </form>
          ) : chosen ? <Done title={t('يصل طلبك إلى', 'Your order goes to')} change={change(1, t('غيّر العنوان', 'Change the address'))}><bdi>{chosen.street}</bdi>{t('، ', ', ')}<bdi>{chosen.city}</bdi>{t('، ', ', ')}{chosen.postalCode && <><bdi dir="ltr">{chosen.postalCode}</bdi>{t('، ', ', ')}</>}<bdi>{chosen.country}</bdi></Done>
            : <button type="button" className="by-ahead" onClick={() => open(1)}><span className="carved">{t('أين نوصل طلبك؟', 'Where does your order go?')}</span></button>}
        </li>
        <li data-is={step === 2 ? 'now' : step === 3 || named ? 'done' : 'ahead'}>
          {step === 2 ? (
            <form className="by-step" onSubmit={who} noValidate>
              <h2 ref={head} tabIndex={-1}>{t('من يستلم الطلب؟', 'Who receives the order?')}</h2>
              {person.state === 'failed' && <p>{t('لم نستطع تحميل اسمك ورقم هاتفك، اكتبهما هنا.', 'We could not load your name and phone number. Type them here.')}</p>}
              {kept && <p>{KEPT_WORDS[lang]}</p>}
              {[firstName, lastName, phone].map(({ placeholder, ...one }) => <Field key={one.name} {...one} error={one.error || (missed && !one.value.trim() ? CHECKOUT_TROUBLES[lang][one.name as (typeof PERSON_FIELDS)[number]] : undefined)} hint={placeholder && (terms.abroad ? t('نتواصل معك على هذا الرقم.', 'We contact you on this number.') : t('يتصل بك المندوب على هذا الرقم.', 'The courier calls you on this number.'))} />)}
              <Words {...noteField} hint={noteExample} rows={3} />
              <button className="solid">{t('تابع إلى مراجعة الطلب', 'Continue to the review')}</button>
            </form>
          ) : named ? <Done title={t('يستلمه', 'Received by')} change={change(2, t('غيّر المستلم أو أضف ملاحظة', 'Change the person or add a note'))}><bdi>{firstName.value} {lastName.value}</bdi>{t('، ', ', ')}<bdi dir="ltr">{phone.value}</bdi>{note.value.trim() && <span className="by-note">{t('ملاحظتك:', 'Your note:')} <bdi>{note.value}</bdi></span>}</Done>
            : <p className="by-ahead"><span className="carved">{t('من يستلم الطلب؟', 'Who receives the order?')}</span></p>}
        </li>
        <li data-is={step === 3 ? 'now' : 'ahead'}>
          {step === 3 ? <div className="by-step"><h2 ref={head} tabIndex={-1}>{t('راجع طلبك وأكّده', 'Look over your order and confirm it')}</h2><Lines of={facts.products} /><Link className="link" to="/cart">{t('عدّل السلة', 'Change the cart')}</Link></div>
            : <p className="by-ahead"><span className="carved">{t('راجع طلبك وأكّده', 'Look over your order and confirm it')}</span></p>}
        </li>
      </ol>
      <Bill facts={facts} terms={terms} last={step === 3 && <Confirm {...button} press={press} />} />
    </div>
  );
}

/** A step that is behind: its answer has ink. */
const Done = ({ title, change, children }: { title: string; change: ReactNode; children: ReactNode }) => <div className="by-done"><p><span>{title}</span> <strong>{children}</strong></p>{change}</div>;
