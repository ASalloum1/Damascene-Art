import { Minus, Plus, Trash2, Undo2 } from 'lucide-react';
import { Fragment, useEffect, useRef, useState, type ReactNode, type SyntheticEvent } from 'react';
import { Link, useLocation } from 'react-router';
import { api, ApiError } from '../lib/api';
import { errorText, refusedField } from '../lib/answer';
import { counted, PIECES } from '../lib/count';
import { nameOf, useLang } from '../lib/lang';
import { Money } from '../lib/money';
import { photoProps } from '../lib/picture';
import { linePicture, useCart, useSession, type Line } from '../lib/session';
import { useTitle } from '../lib/title';
import { useToast } from '../lib/toast';
import { countByProduct, LimitExceeded, LimitHint, StockRefusal } from '../orders/limits';
import { CART_ERRORS, SOLD_OUT } from '../orders/words';
import { Field } from '../parts/Field';
import { Help } from '../parts/Help';
import '../styles/orders.css';

/** `place`: which line it was, so that the way to bring it back stands there and not above the screen. */
type Gone = { product: number; count: number; name: string; place: number };

export function CartPage() {
  const { t, lang } = useLang();
  const { add } = useSession();
  const { data: cart, failed, error, retry } = useCart();
  const say = useToast();
  useTitle(t('السلة', 'Cart'));
  const [gone, setGone] = useState<Gone | null>(null);
  const [returning, setReturning] = useState(false);
  const putBack = async () => {
    if (!gone || returning) return;
    setReturning(true);
    try { await add(gone.product, gone.count); setGone(null); } catch (refused) { say({ kind: 'error', text: errorText(refused, lang, CART_ERRORS.quantity) }); }
    setReturning(false);
  };
  const refused = (useLocation().state as { refused?: string } | null)?.refused; // what the guest chose before signing in did not fit
  const lines = cart?.product_carts ?? [];
  // The customer sees one line for each product.
  const groups = [...Map.groupBy(lines, (line) => line.product_id).values()], counts = countByProduct(lines);
  const blocked = lines.some((line) => !line.in_stock || !line.quantity_available || !line.customer_visible || (counts.get(line.product_id) ?? 0) > line.max_quantity);

  const back = gone && <Removed key={gone.product} name={gone.name} busy={returning} onBack={putBack} />;
  return (
    <>
    <div className="cart">
      <h1>{t('سلتك', 'Your cart')}</h1>
      {refused && <p className="cart-gone" role="alert">{refused === 'cart_quantity_limit' ? t('لم نضف المنتج الذي اخترته: وصلت إلى أقصى كمية منه في الطلب الواحد.', 'The product you chose was not added: you already have the most of it that one order allows.') : refused === 'insufficient_stock' || refused === 'sold_out' || refused === 'product_unavailable' ? t('لم نضف المنتج الذي اخترته: هذه الكمية غير متوفرة الآن.', 'The product you chose was not added: that quantity is not available now.') : t('لم نضف المنتج الذي اخترته. افتح صفحته وحاول مجدداً.', 'The product you chose was not added. Open its page and try again.')}</p>}
      <p className="sr" role="status">{gone && <>{t('أُزيل من سلتك:', 'Removed from your cart:')} {gone.name}</>}</p>
      {!cart ? failed
        ? <div className="notice" role="alert"><p>{t('تعذّر تحميل السلة', 'Could not load your cart')}. {errorText(error, lang, CART_ERRORS.load)}</p><button className="solid" onClick={retry}>{t('إعادة المحاولة', 'Try again')}</button></div>
        : <p className="notice" aria-busy="true">{t('تصل سلتك…', 'Your cart is on its way…')}</p>
        : !lines.length ? (
          <>{back}<div className="notice"><p>{t('سلتك فارغة.', 'Your cart is empty.')}</p><Link className="solid" to="/shop">{t('تسوّق المنتجات', 'Shop the products')}</Link></div></>
        ) : (
          <div className="cart-in">
            <ul className="lines">{groups.map((rows, i) => <Fragment key={rows[0].product_id}>{gone?.place === i && <li>{back}</li>}<CartLine rows={rows} place={i} onGone={setGone} /></Fragment>)}{gone && gone.place >= groups.length && <li>{back}</li>}</ul>
            <aside className="bill" aria-label={t('الحساب', 'The bill')}>
              <dl>
                <div><dt>{counted(cart.items_count, lang, PIECES, ['product', 'products'])}</dt><dd><Money amount={cart.subtotal} /></dd></div>
                {cart.discount > 0 && <div><dt>{t('الخصم', 'Discount')}</dt><dd><Money amount={-cart.discount} /></dd></div>}
                <div className="bill-total"><dt>{t('المجموع', 'Total')}</dt><dd><Money amount={cart.total} /></dd></div>
              </dl>
              <Coupon applied={cart.cart?.coupon_name ?? null} />
              <p>{t('أجرة التوصيل غير محسوبة هنا: تدفعها للمندوب عند الاستلام، ولا نعرف مبلغها قبل ذلك.', 'Delivery is not included here: you pay the courier when your order arrives, and the amount is not known before.')}</p>
              {blocked ? <p role="alert"><strong>{t('عدّل المنتجات المشار إليها أولاً.', 'Change the marked products first.')}</strong></p> : <Link className="solid" to="/checkout">{t('إتمام الطلب', 'Check out')}</Link>}
            </aside>
          </div>
        )}
    </div>
    <Help>{t('اسألنا عن أي منتج في سلتك، أو عن طريقة الطلب.', 'Ask us about any product in your cart, or about how to order.')}</Help>
    </>
  );
}

/** Where a product was: its button is gone with it, so the focus goes to the way to bring it back. */
function Removed({ name, busy, onBack }: { name: string; busy: boolean; onBack: () => void }) {
  const { t } = useLang(), button = useRef<HTMLButtonElement>(null);
  useEffect(() => button.current?.focus({ preventScroll: true }), []);
  return <div className="line-gone"><p>{t('أُزيل من سلتك:', 'Removed from your cart:')} <bdi>{name}</bdi></p><button ref={button} className="outline" onClick={onBack} aria-disabled={busy || undefined}><Undo2 aria-hidden /> {t('أعده إلى السلة', 'Put it back')}</button></div>;
}

/** One coupon for a cart. An unknown or refused code is about the field, so it is said under it; any other failure is a toast. */
function Coupon({ applied }: { applied: string | null }) {
  const { t, lang } = useLang();
  const { refresh } = useSession();
  const say = useToast();
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [trouble, setTrouble] = useState<unknown>(null);
  const place = useRef<HTMLDivElement>(null);
  const next = () => requestAnimationFrame(() => place.current?.querySelector<HTMLElement>('input, button')?.focus());
  const apply = async (event: SyntheticEvent) => {
    event.preventDefault();
    if (busy) return;
    if (!code.trim()) { setTrouble('required'); next(); return; }
    setBusy(true); setTrouble(null);
    try {
      await api('/customers/carts/apply-coupon', { method: 'POST', body: { code: code.trim() } });
      await refresh();
      setCode('');
      say({ kind: 'done', text: t('تم تطبيق الكوبون', 'Coupon applied.') });
      next();
    } catch (error) {
      if (error instanceof ApiError && (error.status === 404 || refusedField(error, ['code']))) { setTrouble(error); next(); } else say({ kind: 'error', text: errorText(error, lang, CART_ERRORS.applyCoupon) });
    }
    setBusy(false);
  };
  const remove = async () => {
    setBusy(true);
    try { await api('/customers/carts/remove-coupon', { method: 'POST' }); await refresh(); next(); } catch (error) { say({ kind: 'error', text: errorText(error, lang, CART_ERRORS.removeCoupon) }); }
    setBusy(false);
  };
  return (
    <div className="coupon" ref={place}>
      {applied ? (
        <p>{t('الكوبون المطبّق', 'Applied coupon')}: <strong><bdi dir="ltr">{applied}</bdi></strong> <button className="line-remove" onClick={remove} disabled={busy} aria-label={t(`أزل الكوبون ${applied}`, `Remove coupon ${applied}`)}><Trash2 aria-hidden /> {t('أزل', 'Remove')}</button></p>
      ) : (
        <form onSubmit={apply} noValidate>
          <Field label={t('كوبون الخصم', 'Coupon code')} name="coupon" dir="ltr" autoComplete="off" spellCheck={false} value={code} onChange={(event) => { setCode(event.target.value); setTrouble(null); }}
            error={trouble !== null && (trouble === 'required' ? t('أدخل رمز الكوبون', 'Enter a coupon code.') : errorText(trouble, lang, CART_ERRORS.applyCoupon))} />
          <button className="outline" disabled={busy}>{busy ? t('جارٍ التطبيق…', 'Applying…') : t('تطبيق', 'Apply')}</button>
        </form>
      )}
    </div>
  );
}

function CartLine({ rows, place, onGone }: { rows: Line[]; place: number; onGone: (gone: Gone | null) => void }) {
  const { t, lang } = useLang();
  const { change, remove, refresh } = useSession();
  const [busy, setBusy] = useState(false);
  const [refusal, setRefusal] = useState<{ error: unknown; removing: boolean } | null>(null);
  const running = useRef(false); // a second press before the answer does nothing, even in the same moment
  const line = rows[0], name = nameOf(line.product, lang) || t('منتج غير متوفر', 'Unavailable product'), picture = linePicture(line), limit = line.max_quantity;
  const count = rows.reduce((sum, row) => sum + row.count, 0), price = rows.reduce((sum, row) => sum + row.current_sum_price, 0);
  const onSale = line.in_stock && line.customer_visible;
  const run = async (work: () => Promise<void>, removing = false) => {
    if (running.current) return;
    running.current = true; setBusy(true); setRefusal(null);
    try { await work(); } catch (error) {
      setRefusal({ error, removing });
      if (error instanceof ApiError && error.code) void refresh(); // the shelf changed, so the line says how it stands now
    }
    running.current = false; setBusy(false);
  };
  const fewer = () => change(rows.find((row) => row.count > 1) ?? rows[rows.length - 1], -1);
  const gone = async () => { for (const row of rows) await remove(row); onGone({ product: line.product_id, count, name, place }); };
  const code = refusal?.error instanceof ApiError ? refusal.error.code : null;

  let note: ReactNode = null;
  if (!onSale) note = <StockRefusal gone product={line.product_id}>{SOLD_OUT[lang].inCart}</StockRefusal>;
  else if (refusal && code === 'cart_quantity_limit') note = <LimitHint product={line.product_id} limit={limit} />;
  else if (refusal && (code === 'insufficient_stock' || code === 'sold_out')) note = <StockRefusal gone={code === 'sold_out'} product={line.product_id} />;
  else if (refusal) note = errorText(refusal.error, lang, refusal.removing ? CART_ERRORS.remove : CART_ERRORS.quantity);
  else if (count > limit) note = <LimitExceeded limit={limit} />;
  else if (!line.quantity_available) note = <StockRefusal product={line.product_id} />;
  else if (count === limit) note = <LimitHint product={line.product_id} limit={limit} />;
  return (
    <li className="line" data-problem={!onSale || !line.quantity_available || count > limit || undefined} aria-busy={busy || undefined}>
      <Link className="line-picture" to={`/products/${line.product_id}`} tabIndex={-1} aria-hidden="true">{picture && <img {...photoProps(picture, '112px')} alt="" width={112} height={140} loading="lazy" />}</Link>
      <div className="line-words">
        <Link to={`/products/${line.product_id}`}><bdi>{name}</bdi></Link>
        {onSale && count > 1 && <p className="fine"><Money amount={line.current_unit_price} /> {t('للواحد', 'each')}</p>}
        <p aria-live="polite" className="line-note">{note}</p>
      </div>
      <div className="line-end">
        {onSale && <strong><Money amount={price} /></strong>}
        <div className="line-tools">
          {onSale && (limit > 1 || count > 1) && (
            <div className="stepper" role="group" aria-label={t(`كمية ${name}`, `Quantity of ${name}`)}>
              <button onClick={() => run(fewer)} disabled={busy || count === 1} aria-label={t('أقل', 'Fewer')}><Minus aria-hidden /></button>
              <output>{count}</output>
              <button onClick={() => run(() => change(line, 1))} disabled={busy || count >= limit} aria-label={t('أكثر', 'More')}><Plus aria-hidden /></button>
            </div>
          )}
          <button className="line-remove" onClick={() => run(gone, true)} aria-disabled={busy || undefined} aria-label={t(`أزل ${name}`, `Remove ${name}`)}><Trash2 aria-hidden /> {t('أزل', 'Remove')}</button>
        </div>
      </div>
    </li>
  );
}
