import { Minus, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Link, useLocation } from 'react-router';
import { ApiError } from '../lib/api';
import { counted, PIECES } from '../lib/count';
import { nameOf, useLang } from '../lib/lang';
import { Money } from '../lib/money';
import { linePicture, useSession, type Line } from '../lib/session';
import { useTitle } from '../lib/title';

export function CartPage() {
  const { t, lang } = useLang();
  const { state, cart, cartFailed, refresh, add } = useSession();
  useTitle(t('السلة', 'Cart'));
  const [gone, setGone] = useState<{ product: number; count: number; name: string } | null>(null);
  const [returning, setReturning] = useState(false);
  const putBack = async () => { if (!gone) return; setReturning(true); await add(gone.product, gone.count).then(() => setGone(null), (error) => console.error('CartPage.putBack', error)); setReturning(false); };
  const refused = (useLocation().state as { refused?: string } | null)?.refused; // what the guest chose before signing in did not fit
  const lines = cart?.product_carts ?? [];
  // The server keeps a row for each time a product was added. The customer sees one line for each product.
  const groups = [...Map.groupBy(lines, (line) => line.product_id).values()];
  const blocked = lines.some((line) => !line.in_stock || !line.quantity_available || !line.customer_visible);

  return (
    <div className="cart">
      <h1>{t('سلتك', 'Your cart')}</h1>
      {refused && <p className="cart-gone" role="alert">{refused === 'cart_quantity_limit' ? t('لم نضف المنتج الذي اخترته: وصلت إلى أقصى كمية منه في الطلب الواحد.', 'The product you chose was not added: you already have the most of it that one order allows.') : refused === 'insufficient_stock' || refused === 'sold_out' || refused === 'product_unavailable' ? t('لم نضف المنتج الذي اخترته: هذه الكمية غير متوفرة الآن.', 'The product you chose was not added: that quantity is not available now.') : t('لم نضف المنتج الذي اخترته. افتح صفحته وحاول مجدداً.', 'The product you chose was not added. Open its page and try again.')}</p>}
      <p className="cart-gone" role="status">{gone && <>{t('أُزيل من سلتك:', 'Removed from your cart:')} <bdi>{gone.name}</bdi>. <button className="link" onClick={putBack} disabled={returning}>{t('أعده', 'Put it back')}</button></>}</p>
      {state === 'asking' || (state === 'in' && !cart && !cartFailed) ? <p className="notice" aria-busy="true">{t('تصل سلتك…', 'Your cart is on its way…')}</p>
        : state === 'guest' ? (
          <div className="notice"><p>{t('سجّل الدخول لترى سلتك وتضيف إليها.', 'Sign in to see your cart and add to it.')}</p><Link className="solid" to="/login" state={{ from: '/cart' }}>{t('تسجيل الدخول', 'Sign in')}</Link></div>
        ) : cartFailed && !cart ? <p className="notice" role="alert">{t('لم تصل سلتك من الخادم.', 'Your cart did not arrive from the server.')} <button className="link" onClick={() => void refresh()}>{t('حاول مجدداً', 'Try again')}</button></p>
          : !lines.length ? (
            <div className="notice"><p>{t('سلتك فارغة.', 'Your cart is empty.')}</p><Link className="solid" to="/shop">{t('إلى المتجر', 'To the shop')}</Link></div>
          ) : (
            <div className="cart-in">
              <ul className="lines">{groups.map((rows) => <CartLine key={rows[0].product_id} rows={rows} onGone={setGone} />)}</ul>
              <aside className="bill" aria-label={t('الحساب', 'The bill')}>
                <dl>
                  <div><dt>{counted(cart!.items_count, lang, PIECES, ['product', 'products'])}</dt><dd><Money amount={cart!.subtotal} /></dd></div>
                  {cart!.discount > 0 && <div><dt>{t('الخصم', 'Discount')}</dt><dd><Money amount={-cart!.discount} /></dd></div>}
                  <div className="bill-total"><dt>{t('المجموع', 'Total')}</dt><dd><Money amount={cart!.total} /></dd></div>
                </dl>
                <p>{t('أجرة الشحن غير محسوبة هنا، وتدفعها للمندوب عند الاستلام.', 'Shipping is not included here. You pay it to the courier on delivery.')}</p>
                {blocked ? <p role="alert"><strong>{t('عدّل المنتجات المشار إليها أولاً.', 'Change the marked products first.')}</strong></p> : <Link className="solid" to="/checkout">{t('إتمام الطلب', 'Check out')}</Link>}
              </aside>
            </div>
          )}
    </div>
  );
}

function CartLine({ rows, onGone }: { rows: Line[]; onGone: (gone: { product: number; count: number; name: string } | null) => void }) {
  const { t, lang } = useLang();
  const { change, remove } = useSession();
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const line = rows[0], name = nameOf(line.product, lang), picture = linePicture(line);
  const count = rows.reduce((sum, row) => sum + row.count, 0), price = rows.reduce((sum, row) => sum + row.current_sum_price, 0);
  const fewer = () => change(rows.find((row) => row.count > 1) ?? rows[rows.length - 1], -1);
  const gone = async () => { for (const row of rows) await remove(row); onGone({ product: line.product_id, count, name }); };
  const run = async (work: () => Promise<void>) => {
    setBusy(true); setNote(null);
    try { await work(); } catch (error) {
      const code = error instanceof ApiError ? error.code : null;
      setNote(code === 'insufficient_stock' || code === 'sold_out' ? t('لا تتوفر كمية أكبر الآن.', 'No larger quantity is available now.') : code === 'cart_quantity_limit' ? t(`أقصى كمية في الطلب الواحد ${line.max_quantity}.`, `The most in one order is ${line.max_quantity}.`) : t('لم يُحفظ التغيير. حاول مجدداً.', 'The change was not saved. Try again.'));
    }
    setBusy(false);
  };
  const problem = !line.customer_visible || !line.in_stock ? t('غير متوفر حالياً. أزله لتكمل الطلب.', 'Not available right now. Remove it to go on.') : !line.quantity_available ? t('هذه الكمية غير متوفرة. اختر كمية أقل.', 'That quantity is not available. Choose fewer.') : null;
  return (
    <li className="line" data-problem={problem ? true : undefined} aria-busy={busy || undefined}>
      <Link className="line-picture" to={`/products/${line.product_id}`} tabIndex={-1} aria-hidden="true">{picture && <img src={picture} alt="" width={112} height={140} loading="lazy" />}</Link>
      <div className="line-words">
        <Link to={`/products/${line.product_id}`}><bdi>{name}</bdi></Link>
        {line.in_stock && count > 1 && <p className="fine"><Money amount={line.current_unit_price} /> {t('للواحد', 'each')}</p>}
        <p aria-live="polite" className="line-note">{problem ?? note}</p>
      </div>
      <div className="line-end">
        {line.in_stock && <strong><Money amount={price} /></strong>}
        <div className="line-tools">
          {line.in_stock && (line.max_quantity > 1 || count > 1) && (
            <div className="stepper" role="group" aria-label={t(`كمية ${name}`, `Quantity of ${name}`)}>
              <button onClick={() => run(fewer)} disabled={busy || count === 1} aria-label={t('أقل', 'Fewer')}><Minus aria-hidden /></button>
              <output>{count}</output>
              <button onClick={() => run(() => change(line, 1))} disabled={busy || count >= line.max_quantity} aria-label={t('أكثر', 'More')}><Plus aria-hidden /></button>
            </div>
          )}
          <button className="icon" onClick={() => run(gone)} disabled={busy} aria-label={t(`أزل ${name}`, `Remove ${name}`)}><Trash2 aria-hidden /></button>
        </div>
      </div>
    </li>
  );
}
