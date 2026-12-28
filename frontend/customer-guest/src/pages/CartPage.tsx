import { Minus, Plus, Trash2, Undo2 } from 'lucide-react';
import { Fragment, useEffect, useRef, useState, type ReactNode, type SyntheticEvent } from 'react';
import { Link, useLocation } from 'react-router';
import { countWords } from '@shared/countWords.mjs';
import { api, ApiError } from '../lib/api';
import { errorText, refusedField } from '../lib/answer';
import { byProduct, linePicture, onSale, tooMany, type Line } from '../lib/cart';
import { useLang } from '../lib/lang';
import { Money } from '../lib/money';
import { photoProps } from '../lib/picture';
import { useCart, useSession } from '../lib/session';
import { useTitle } from '../lib/title';
import { useToast } from '../lib/toast';
import { lineName } from '../orders/checkoutFacts';
import { LimitExceeded, LimitHint, StockRefusal } from '../orders/limits';
import { CART_ERRORS, SOLD_OUT } from '../orders/words';
import { BillHead } from '../parts/BillHead';
import { Field } from '../parts/Field';
import { Help } from '../parts/Help';
import { Trouble } from '../parts/Trouble';
import '../styles/orders.css';

/** `place`: which line it was, so that the way to bring it back stands there and not above the screen. */
type Gone = { product: number | null; count: number; name: string; place: number };

export function CartPage() {
  const { t, lang } = useLang();
  const { add } = useSession();
  const { data: cart, failed, error, retry } = useCart();
  useTitle(t('السلة', 'Cart'));
  const [gone, setGone] = useState<Gone | null>(null);
  const [returning, setReturning] = useState(false);
  const [notBack, setNotBack] = useState<unknown>(null);
  const leftCart = (one: Gone | null) => { setGone(one); setNotBack(null); };
  const putBack = async () => {
    if (!gone?.product || returning) return;
    setReturning(true); setNotBack(null);
    try { await add(gone.product, gone.count); setGone(null); } catch (error) { setNotBack(error); }
    setReturning(false);
  };
  const refused = (useLocation().state as { refused?: string } | null)?.refused; // what the guest chose before signing in did not fit
  const lines = cart?.product_carts ?? [];
  const groups = byProduct(lines), blocked = tooMany(lines).length > 0;

  const back = gone && <Removed key={gone.product} name={gone.name} busy={returning} onBack={gone.product ? putBack : null} trouble={notBack !== null && errorText(notBack, lang, CART_ERRORS.quantity)} />;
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
            <ul className="lines">{groups.map(({ key, rows }, i) => <Fragment key={key}>{gone?.place === i && <li>{back}</li>}<CartLine rows={rows} place={i} onGone={leftCart} /></Fragment>)}{gone && gone.place >= groups.length && <li>{back}</li>}</ul>
            <aside className="bill" aria-label={t('الحساب', 'The bill')}><div className="bill-in">
              <BillHead />
              <dl>
                <div><dt>{countWords('product', cart.items_count, lang)}</dt><dd><Money amount={cart.subtotal} /></dd></div>
                {cart.discount > 0 && <div><dt>{t('الخصم', 'Discount')}</dt><dd><Money amount={-cart.discount} /></dd></div>}
                <div className="bill-total"><dt>{t('المجموع', 'Total')}</dt><dd><Money amount={cart.total} /></dd></div>
              </dl>
              <Coupon applied={cart.cart?.coupon_name ?? null} />
              <p>{t('أجرة التوصيل غير محسوبة هنا: داخل سوريا تدفعها للمندوب عند الاستلام، وخارجها نتفق معك عليها.', 'Delivery is not included here: inside Syria you pay the courier when your order arrives, and for other countries we agree on it with you.')}</p>
              {blocked ? <p role="alert"><strong>{t('خفّض كمية المنتجات المشار إليها أولاً.', 'Lower the quantity of the marked products first.')}</strong></p> : <Link className="solid" to="/checkout">{t('إتمام الطلب', 'Check out')}</Link>}
            </div></aside>
          </div>
        )}
    </div>
    <Help>{t('اسألنا عن أي منتج في سلتك، أو عن طريقة الطلب.', 'Ask us about any product in your cart, or about how to order.')}</Help>
    </>
  );
}

/** Where a product was: its button is gone with it, so the focus goes to the way to bring it back. A product that is no longer sold has none. */
function Removed({ name, busy, onBack, trouble }: { name: string; busy: boolean; onBack: (() => void) | null; trouble: ReactNode }) {
  const { t } = useLang(), place = useRef<HTMLDivElement>(null);
  useEffect(() => (place.current?.querySelector('button') ?? place.current?.querySelector('p'))?.focus({ preventScroll: true }), []);
  return <div className="line-gone" ref={place}><p tabIndex={-1}>{t('أُزيل من سلتك:', 'Removed from your cart:')} <bdi>{name}</bdi></p><Trouble>{trouble}</Trouble>{onBack && <button className="outline" onClick={onBack} aria-disabled={busy || undefined}><Undo2 aria-hidden /> {t('أعده إلى السلة', 'Put it back')}</button>}</div>;
}

/** One coupon for a cart. An unknown or refused code is about the field, so it is said under it; any other failure under the button. */
function Coupon({ applied }: { applied: string | null }) {
  const { t, lang } = useLang();
  const { refresh } = useSession();
  const say = useToast();
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [trouble, setTrouble] = useState<unknown>(null);
  const [failure, setFailure] = useState<{ error: unknown; removing: boolean } | null>(null);
  const place = useRef<HTMLDivElement>(null);
  const next = () => requestAnimationFrame(() => place.current?.querySelector<HTMLElement>('input, button')?.focus());
  const apply = async (event: SyntheticEvent) => {
    event.preventDefault();
    if (busy) return;
    setFailure(null);
    if (!code.trim()) { setTrouble('required'); next(); return; }
    setBusy(true); setTrouble(null);
    try {
      await api('/customers/carts/apply-coupon', { method: 'POST', body: { code: code.trim() } });
      await refresh();
      setCode('');
      say({ kind: 'done', text: t('تم تطبيق الكوبون', 'Coupon applied.') });
      next();
    } catch (error) {
      if (error instanceof ApiError && (error.status === 404 || refusedField(error, ['code']))) { setTrouble(error); next(); } else setFailure({ error, removing: false });
    }
    setBusy(false);
  };
  const remove = async () => {
    if (busy) return;
    setBusy(true); setFailure(null);
    try { await api('/customers/carts/remove-coupon', { method: 'POST' }); await refresh(); next(); } catch (error) { setFailure({ error, removing: true }); }
    setBusy(false);
  };
  return (
    <div className="coupon" ref={place}>
      {applied ? (
        <p>{t('الكوبون المطبّق', 'Applied coupon')}: <strong><bdi dir="ltr">{applied}</bdi></strong> <button className="line-remove" onClick={remove} aria-disabled={busy || undefined} aria-label={t(`أزل الكوبون ${applied}`, `Remove coupon ${applied}`)}><Trash2 aria-hidden /> {t('أزل', 'Remove')}</button></p>
      ) : (
        <form onSubmit={apply} noValidate>
          <Field label={t('كوبون الخصم', 'Coupon code')} name="coupon" dir="ltr" autoComplete="off" spellCheck={false} value={code} onChange={(event) => { setCode(event.target.value); setTrouble(null); }}
            error={trouble !== null && (trouble === 'required' ? t('أدخل رمز الكوبون', 'Enter a coupon code.') : errorText(trouble, lang, CART_ERRORS.applyCoupon))} />
          <button className="outline" aria-disabled={busy || undefined}>{busy ? t('جارٍ التطبيق…', 'Applying…') : t('تطبيق', 'Apply')}</button>
        </form>
      )}
      <Trouble>{failure && errorText(failure.error, lang, failure.removing ? CART_ERRORS.removeCoupon : CART_ERRORS.applyCoupon)}</Trouble>
    </div>
  );
}

function CartLine({ rows, place, onGone }: { rows: Line[]; place: number; onGone: (gone: Gone | null) => void }) {
  const { t, lang } = useLang();
  const { change, remove, refresh } = useSession();
  const [busy, setBusy] = useState(false);
  const [refusal, setRefusal] = useState<{ error: unknown; removing: boolean } | null>(null);
  const running = useRef(false); // a second press before the answer does nothing, even in the same moment
  const line = rows[0], name = lineName(line, lang), picture = linePicture(line), limit = line.max_quantity;
  const count = rows.reduce((sum, row) => sum + row.count, 0), price = rows.reduce((sum, row) => sum + row.current_sum_price, 0);
  const sold = onSale(line);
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
  const gone = async () => { for (const row of rows) await remove(row); onGone({ product: sold ? line.product_id : null, count, name, place }); };
  const code = refusal?.error instanceof ApiError ? refusal.error.code : null;

  // A product the store hid or deleted has no page.
  const page = line.customer_visible ? `/products/${line.product_id}` : null, image = picture && <img {...photoProps(picture, '112px')} alt="" width={112} height={140} loading="lazy" />;
  let note: ReactNode = null;
  if (!sold) note = <StockRefusal gone product={line.product_id}>{SOLD_OUT[lang].inCart}</StockRefusal>;
  else if (refusal && code === 'cart_quantity_limit') note = <LimitHint product={line.product_id!} limit={limit} />;
  else if (refusal && (code === 'insufficient_stock' || code === 'sold_out')) note = <StockRefusal gone={code === 'sold_out'} product={line.product_id} />;
  else if (refusal) note = errorText(refusal.error, lang, refusal.removing ? CART_ERRORS.remove : CART_ERRORS.quantity);
  else if (count > limit) note = <><LimitExceeded limit={limit} /> <LimitHint product={line.product_id!} limit={limit} /></>;
  else if (!line.quantity_available) note = <StockRefusal product={line.product_id} />;
  else if (count === limit) note = <LimitHint product={line.product_id!} limit={limit} />;
  return (
    <li className="line" data-problem={!sold || !line.quantity_available || count > limit || undefined} aria-busy={busy || undefined}>
      {page ? <Link className="line-picture" to={page} tabIndex={-1} aria-hidden="true">{image}</Link> : <span className="line-picture">{image}</span>}
      <div className="line-words">
        {page ? <Link to={page}><bdi>{name}</bdi></Link> : <strong><bdi>{name}</bdi></strong>}
        {sold && count > 1 && <p className="fine"><Money amount={line.current_unit_price} /> {t('للواحد', 'each')}</p>}
        <p aria-live="polite" className="line-note">{note}</p>
      </div>
      <div className="line-end">
        {sold && <strong><Money amount={price} /></strong>}
        <div className="line-tools">
          {sold && (limit > 1 || count > 1) && (
            <div className="stepper" role="group" aria-label={t(`كمية ${name}`, `Quantity of ${name}`)}>
              <button onClick={() => { if (count > 1) void run(fewer); }} aria-disabled={busy || count === 1 || undefined} aria-label={t('أقل', 'Fewer')}><Minus aria-hidden /></button>
              <output>{count}</output>
              <button onClick={() => { if (count < limit) void run(() => change(line, 1)); }} aria-disabled={busy || count >= limit || undefined} aria-label={t('أكثر', 'More')}><Plus aria-hidden /></button>
            </div>
          )}
          <button className="line-remove" onClick={() => run(gone, true)} aria-disabled={busy || undefined} aria-label={t(`أزل ${name}`, `Remove ${name}`)}><Trash2 aria-hidden /> {t('أزل', 'Remove')}</button>
        </div>
      </div>
    </li>
  );
}
