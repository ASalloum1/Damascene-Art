import { countryName, suggestedCountry } from '@shared/countries.mjs';
import { focusFirstInvalid } from '@shared/focusFirstInvalid.mjs';
import { useEffect, useId, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { AddressFields } from '../account/AddressFields';
import { addressError, EMPTY_ADDRESS, saveAddress, useAddresses, useAddressForm } from '../account/addresses';
import { errorText } from '../lib/answer';
import { api, ApiError } from '../lib/api';
import { counted, PIECES } from '../lib/count';
import { nameOf, useLang, type Lang } from '../lib/lang';
import { mine, useLoad } from '../lib/load';
import { Money } from '../lib/money';
import { hideBroken } from '../lib/picture';
import { linePicture, useCart, useSession, type Cart, type Line } from '../lib/session';
import { useTitle } from '../lib/title';
import { useToast } from '../lib/toast';
import { Choice, Field, Words } from '../parts/Field';
import { Empty, Failed, PageHead, Waiting } from '../parts/States';
import { countByProduct, LimitExceeded, LimitHint, SoldOutRefusal, StockRefusal } from './limits';
import { SHIPPING, SOLD_OUT } from './words';
import type { Order } from './orders';
import '../styles/orders.css';

type Person = { first_name: string; last_name: string; phone: string };
type Part = keyof Person | 'address_id' | 'note';
const PERSON = ['first_name', 'last_name', 'phone'] as const;
const WRONG: Record<Part, [ar: string, en: string]> = {
  first_name: ['يرجى إدخال الاسم الأول', 'Enter your first name.'],
  last_name: ['يرجى إدخال اسم العائلة', 'Enter your last name.'],
  phone: ['يرجى إدخال رقم هاتف صحيح', 'Enter a valid phone number.'],
  address_id: ['يرجى اختيار عنوان توصيل صالح', 'Choose a valid delivery address.'],
  note: ['الملاحظات غير صالحة', 'Check the order notes.'],
};
const ADDRESS_PARTS = new Set(['address_id', 'country', 'city', 'street', 'zip_code']);
const PRICES_CHANGED = 'Cart prices changed. Review the current prices before confirming.';
const EMPTY_CART = new Set(['Your cart is empty.', 'No in progress cart found.']);

type Refused = { product_id: number | null; name: string };
/** What stopped the order: products that are not there in that quantity, or a quantity over the limit of one order. */
type Refusal = { items: Refused[]; limits?: undefined } | { items?: undefined; limits: (Refused & { max_quantity: number })[] };
/** The server repeats a product that was added twice. Deleted ones have no number. */
const once = (items: Refused[]) => items.filter(({ product_id: id }, at) => id === null || items.findIndex((one) => one.product_id === id) === at);
const lineName = (line: Line, lang: Lang) => nameOf(line.product, lang) || (lang === 'en' ? 'Unavailable product' : 'منتج غير متوفر');

export function Checkout() {
  const { t } = useLang();
  const cart = useCart();
  useTitle(t('إتمام الطلب', 'Checkout'));
  // The order leads there; its page is here by then, so the emptied cart never shows on the way.
  useEffect(() => { void import('./Confirmation'); }, []);
  const empty = cart.data?.product_carts.length === 0;
  return (
    <div className="page checkout">
      <PageHead title={t('إتمام الطلب', 'Checkout')} />
      {empty
        ? <Empty action={<Link className="solid" to="/shop">{t('تصفّح المتجر', 'Browse the shop')}</Link>}><p><strong>{t('سلتك فارغة', 'Your cart is empty')}</strong></p><p>{t('أضف منتجاً إلى السلة قبل إتمام الطلب.', 'Add a product to your cart before checkout.')}</p></Empty>
        : <Form cart={cart} />}
    </div>
  );
}

function Form({ cart: { data: cart, failed, retry } }: { cart: ReturnType<typeof useCart> }) {
  const { t, lang } = useLang();
  const { refresh } = useSession();
  const go = useNavigate(), say = useToast(), waits = useId();
  const box = useRef<HTMLDivElement>(null);
  const words = SHIPPING[lang];

  // The saved name and phone fill the fields until the customer types over them.
  const profile = useLoad(mine('recipient'), () => api<{ data: { profile: Person } }>('/customers/profile').then((answer) => answer.data.profile), 0);
  const [typed, setTyped] = useState<Partial<Person>>({});
  const person = Object.fromEntries(PERSON.map((field) => [field, typed[field] ?? profile.data?.[field] ?? ''])) as Person;

  const addresses = useAddresses();
  const [chosen, setChosen] = useState<number | 'new' | null>(null);
  const list = addresses.data ?? [];
  const address = chosen === 'new' ? undefined : list.find((one) => one.id === chosen) ?? list[0];
  const adding = Boolean(addresses.data) && !address;
  const entry = useAddressForm({ ...EMPTY_ADDRESS, country: suggestedCountry() });
  const [saving, setSaving] = useState(false);

  const [note, setNote] = useState('');
  const [wrong, setWrong] = useState<Partial<Record<Part, true>>>({});
  const [refusal, setRefusal] = useState<Refusal | null>(null);
  const [changed, setChanged] = useState(false);
  const [accepted, setAccepted] = useState(false);
  const [busy, setBusy] = useState(false);
  // The cart is empty from now on, but this page says so only once the customer has left it for the confirmation.
  const placed = useRef(false);
  useEffect(() => () => { if (placed.current) void refresh({ emptied: true }); }, [refresh]);
  const right = (part: Part) => setWrong((now) => ({ ...now, [part]: undefined }));
  const told = (part: Part) => wrong[part] && t(...WRONG[part]);

  const lines = cart?.product_carts ?? [];
  const review = Boolean(cart?.price_review_required || changed);
  // The country in use, the one being typed too. Until there is one, the terms are those of Syria.
  const abroad = adding ? entry.form.country !== 'SY' : address?.is_domestic === false;

  const keepAddress = async () => {
    if (!entry.check()) { focusFirstInvalid(box); return; }
    setSaving(true);
    try {
      const saved = await saveAddress(entry.form);
      setChosen(saved.id); right('address_id');
      entry.reset({ ...EMPTY_ADDRESS, country: suggestedCountry() });
      // The pressed button goes with the form.
      requestAnimationFrame(() => box.current?.querySelector<HTMLElement>('[name="address"]:checked')?.focus());
    } catch (error) {
      if (entry.refuse(error)) focusFirstInvalid(box); else say({ kind: 'error', text: addressError(error, lang) });
    }
    setSaving(false);
  };

  const refused = async (error: ApiError) => {
    const { body, status, code } = error, data = (body.data ?? {}) as { over_limit_items?: (Refused & { max_quantity: number })[]; unavailable_items?: Refused[] };
    if (status === 422 && code === 'cart_quantity_limit') { setRefusal({ limits: data.over_limit_items ?? [] }); return; }
    if (status === 422 && body.errors) {
      const found: Partial<Record<Part, true>> = {};
      for (const key of Object.keys(body.errors)) { if (ADDRESS_PARTS.has(key)) found.address_id = true; else if (key in WRONG) found[key as Part] = true; }
      setWrong(found); focusFirstInvalid(box);
      if ('payment_method' in (body.errors as object) || !Object.keys(found).length) say({ kind: 'error', text: errorText(error, lang, { byField: { payment_method: ['طريقة الدفع غير متاحة، حدّث الصفحة ثم أعد المحاولة.', 'This payment method is unavailable. Refresh the page and try again.'] } }) });
      return;
    }
    if (error.message === PRICES_CHANGED) {
      setAccepted(false); setChanged(true);
      say({ kind: 'error', text: t('تغيّرت أسعار السلة. راجع الأسعار الحالية ووافق عليها قبل إتمام الطلب.', 'Cart prices have changed. Review and accept the current prices before checkout.') });
      await refresh();
      return;
    }
    if (status === 409 && Array.isArray(data.unavailable_items)) { setRefusal({ items: once(data.unavailable_items) }); await refresh(); return; }
    say({ kind: 'error', text: EMPTY_CART.has(error.message) ? t('سلتك فارغة، أضف منتجاً قبل إتمام الطلب.', 'Your cart is empty. Add a product before checkout.') : errorText(error, lang) });
  };

  const place = async () => {
    const found: Partial<Record<Part, true>> = {};
    for (const field of PERSON) if (!person[field].trim()) found[field] = true;
    if (!address) found.address_id = true;
    setWrong(found);
    if (Object.keys(found).length || !address || !cart) { focusFirstInvalid(box); return; }
    // The bill shows no price for a sold-out product. If it came back in stock meanwhile, the server would accept and
    // charge it, so the customer goes back to the cart first.
    const gone = lines.filter((line) => !line.in_stock);
    if (gone.length) { setRefusal({ items: once(gone.map((line) => ({ product_id: line.product_id, name: line.product.name }))) }); return; }
    setBusy(true);
    try {
      const { data: { order } } = await api<{ data: { order: Order } }>('/customers/checkout', { method: 'POST', body: {
        first_name: person.first_name.trim(), last_name: person.last_name.trim(), phone: person.phone.trim(), address_id: address.id,
        shipping_type: 'standard', payment_method: cart.payment_method, note: note.trim() || null, ...(review && accepted && { price_review_token: cart.price_review_token }),
      } });
      placed.current = true;
      await go('/confirmation', { replace: true, state: { order } });
      return;
    } catch (error) {
      console.error('Checkout.place: the order was not placed', { status: error instanceof ApiError ? error.status : 0 });
      if (error instanceof ApiError) await refused(error); else say({ kind: 'error', text: errorText(error, lang) });
    }
    setBusy(false);
  };

  return (
    <div ref={box} className="checkout-in">
      <div className="checkout-who">
        <section aria-labelledby="who">
          <h2 id="who">{t('معلومات الشحن', 'Shipping information')}</h2>
          <div className="two">
            <Field label={t('الاسم الأول', 'First name')} name="first_name" autoComplete="given-name" value={person.first_name} onChange={(event) => { setTyped((now) => ({ ...now, first_name: event.target.value })); right('first_name'); }} error={told('first_name')} required />
            <Field label={t('اسم العائلة', 'Last name')} name="last_name" autoComplete="family-name" value={person.last_name} onChange={(event) => { setTyped((now) => ({ ...now, last_name: event.target.value })); right('last_name'); }} error={told('last_name')} required />
          </div>
          <Field label={t('رقم الهاتف', 'Phone number')} name="phone" type="tel" autoComplete="tel" placeholder="+963 XXX XXX XXX" value={person.phone} onChange={(event) => { setTyped((now) => ({ ...now, phone: event.target.value })); right('phone'); }} error={told('phone')} required />
        </section>

        <section aria-labelledby="where">
          <h2 id="where">{t('عنوان التوصيل', 'Delivery address')}</h2>
          {!addresses.data ? addresses.failed ? <Failed onRetry={addresses.retry}>{t('تعذّر تحميل العناوين', 'Could not load your addresses')}</Failed> : <Waiting rows={2} /> : (
            <>
              {list.length > 0 && (
                <fieldset className="choices" aria-invalid={wrong.address_id} aria-describedby={wrong.address_id ? 'where-wrong' : undefined}>
                  <legend className="sr">{t('عنوان التوصيل', 'Delivery address')}</legend>
                  {list.map((one) => <Choice key={one.id} name="address" checked={address?.id === one.id} onChange={() => { setChosen(one.id); right('address_id'); }} title={<bdi>{one.street}</bdi>}><span><bdi>{one.city}</bdi>{t('، ', ', ')}<bdi>{countryName(one.country, lang)}</bdi></span></Choice>)}
                  <Choice name="address" checked={adding} onChange={() => { setChosen('new'); right('address_id'); }} title={t('إضافة عنوان جديد', 'Add a new address')} />
                </fieldset>
              )}
              {told('address_id') && <p className="field-error" id="where-wrong" role="alert">{told('address_id')}</p>}
              {adding && (
                <div className="checkout-address">
                  <div className="two"><AddressFields of={entry} id="checkout" disabled={saving} /></div>
                  <button type="button" className="outline" onClick={keepAddress} disabled={saving}>{saving ? t('جارٍ الحفظ…', 'Saving…') : t('حفظ العنوان', 'Save address')}</button>
                </div>
              )}
            </>
          )}
        </section>

        <section aria-labelledby="how">
          <h2 id="how">{words.method}</h2>
          <p><strong>{words.standard}</strong></p>
          {!abroad && <p>{words.notice}</p>}
        </section>
      </div>

      {cart ? <Bill cart={cart} refusal={refusal} /> : <aside className="bill checkout-bill">{failed ? <Failed onRetry={retry}>{t('تعذّر تحميل ملخص الطلب', 'Could not load the order summary')}</Failed> : <Waiting rows={3} />}</aside>}

      <section className="checkout-pay" aria-labelledby="pay">
        <h2 id="pay">{t('طريقة الدفع', 'Payment method')}</h2>
        {abroad ? <p>{words.abroad}</p> : cart && <><p><strong><bdi>{lang === 'ar' ? cart.payment_method_label : cart.payment_method_label_en}</bdi></strong></p><p>{t('تدفع ثمن طلبك نقداً عند وصوله إليك.', 'Pay in cash when your order arrives.')}</p></>}
        <Words label={t('ملاحظات على الطلب', 'Order notes')} optional name="note" rows={2} className="checkout-note" value={note} onChange={(event) => { setNote(event.target.value); right('note'); }} placeholder={t('مثلاً: اتصل بي قبل التوصيل…', 'For example, call before delivery…')} error={told('note')} />
        {refusal && <Stopped refusal={refusal} lines={lines} />}
        {review && (
          <div className="checkout-review">
            <p>{t('راجع السعر الحالي لكل منتج في الملخص قبل تأكيد الطلب.', 'Review each product’s current price in the summary before confirming.')}</p>
            <label className="tick"><input type="checkbox" checked={accepted} onChange={(event) => setAccepted(event.target.checked)} /><span>{t('أوافق على الأسعار المحدثة قبل تأكيد الطلب', 'I accept the updated prices before confirming my order')}</span></label>
          </div>
        )}
        <button type="button" className="solid checkout-place" onClick={place} disabled={busy || !cart || (!profile.data && !profile.failed) || !address || (review && !accepted)} aria-describedby={adding ? waits : undefined}>
          {busy ? t('جارٍ تأكيد الطلب…', 'Confirming order…') : t('تأكيد الطلب', 'Confirm order')}
        </button>
        {adding && <p id={waits} className="fine">{t('احفظ العنوان أولاً لتأكيد الطلب', 'Save the address first to confirm your order')}</p>}
      </section>
    </div>
  );
}

function Bill({ cart, refusal }: { cart: Cart; refusal: Refusal | null }) {
  const { t, lang } = useLang();
  const lines = cart.product_carts, counts = countByProduct(lines);
  const limits = new Map(refusal?.limits?.map((one) => [one.product_id, one.max_quantity]));
  const groups = [...Map.groupBy(lines, (line) => line.product_id).values()];
  return (
    <aside className="bill checkout-bill" aria-labelledby="bill">
      <h2 id="bill">{t('ملخص الطلب', 'Order summary')}</h2>
      <div className="bill-lines" role="group" aria-label={t('منتجات الطلب', 'Order products')} tabIndex={0}>
        <ul>
          {groups.map((rows) => {
            const line = rows[0], count = counts.get(line.product_id) ?? 0, limit = limits.get(line.product_id) ?? line.max_quantity, picture = linePicture(line);
            return (
              <li key={line.product_id} className="bill-line">
                <span className="bill-picture">{picture && <img src={picture} alt="" onError={hideBroken} width={64} height={80} />}</span>
                <div>
                  <p className="bill-name"><bdi>{lineName(line, lang)}</bdi></p>
                  <p className="fine">{t('الكمية', 'Quantity')}: <bdi>{count}</bdi>{line.in_stock ? count > 1 && <> · <Money amount={line.current_unit_price} /> {t('للواحد', 'each')}</> : <> · {SOLD_OUT[lang].now}</>}</p>
                  {count > limit ? <p className="bill-note"><LimitExceeded limit={limit} /></p>
                    : count === limit && line.in_stock && !refusal?.items && (line.quantity_available || limits.has(line.product_id)) && <p className="bill-note"><LimitHint product={line.product_id} limit={limit} /></p>}
                </div>
                {line.in_stock && <strong><Money amount={rows.reduce((sum, row) => sum + row.current_sum_price, 0)} /></strong>}
              </li>
            );
          })}
        </ul>
      </div>
      <dl>
        <div><dt>{counted(cart.items_count, lang, PIECES, ['product', 'products'])}</dt><dd>{cart.discount > 0 && <Money amount={cart.subtotal} />}</dd></div>
        {cart.discount > 0 && <div><dt>{t('الخصم', 'Discount')}</dt><dd><Money amount={-cart.discount} /></dd></div>}
        <div className="bill-total"><dt>{t('الإجمالي', 'Total')}</dt><dd><Money amount={cart.total} /></dd></div>
      </dl>
    </aside>
  );
}

/** The products that stopped the order, and what the customer can do about them. */
function Stopped({ refusal, lines }: { refusal: Refusal; lines: Line[] }) {
  const { t, lang } = useLang();
  const { items, limits } = refusal;
  const refused: (Refused & { max_quantity?: number })[] = items ?? limits;
  // Lowering a quantity cannot help when they are all sold out.
  const soldOut = Boolean(items?.every((item) => lines.find((line) => line.product_id === item.product_id)?.in_stock === false));
  return (
    <div className="checkout-stopped" role="alert">
      <h3>{soldOut ? SOLD_OUT[lang].section : t('راجع الكميات', 'Review quantities')}</h3>
      <ul>
        {refused.map((item, at) => {
          const line = lines.find((one) => one.product_id === item.product_id);
          return <li key={item.product_id ?? `gone-${at}`}><bdi>{line ? lineName(line, lang) : item.name}</bdi>{item.max_quantity !== undefined && <>. <LimitExceeded limit={item.max_quantity} /></>}</li>;
        })}
      </ul>
      {items && (soldOut ? <SoldOutRefusal products={items.map((item) => item.product_id)} lines={lines} /> : <p><StockRefusal product={items.length === 1 ? items[0].product_id : null} /></p>)}
      <Link className="outline" to="/cart">{soldOut ? t('العودة للسلة', 'Back to cart') : t('العودة للسلة واختيار الكمية', 'Back to cart and choose a quantity')}</Link>
    </div>
  );
}
