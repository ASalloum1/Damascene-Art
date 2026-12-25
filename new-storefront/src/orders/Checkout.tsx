import { useEffect, useId } from 'react';
import { Link } from 'react-router';
import { countries } from '../account/addressField';
import { ADDRESS_FIELD_WORDS } from '../account/words/addresses';
import { counted, PIECES } from '../lib/count';
import { useLang } from '../lib/lang';
import { Money } from '../lib/money';
import { hideBroken } from '../lib/picture';
import { Choice, Field, Select, Words } from '../parts/Field';
import { Empty, Failed, PageHead, Waiting } from '../parts/States';
import type { Stopped as Facts, ToOrder } from './checkoutFacts';
import { CHECKOUT } from './checkoutWords';
import { Linked } from './limits';
import { useCheckout } from './useCheckout';
import { SHIPPING } from './words';
import '../styles/orders.css';

export function Checkout() {
  const { t, lang } = useLang();
  const words = CHECKOUT[lang], waits = useId();
  const { form, state, maybePlaced, kept, person, note, address, terms, order, newPrices, stopped, problem, first, ready, confirm, confirming, confirmLabel } = useCheckout();
  // The order leads there; its page is here by then, so the emptied cart never shows on the way.
  useEffect(() => { void import('./Confirmation'); }, []);
  if (state === 'empty') {
    return (
      <div className="page checkout">
        <PageHead title={words.title} />
        <Empty action={<Link className="solid" to={maybePlaced ? '/orders' : '/shop'}>{maybePlaced ? words.myOrders : words.shop}</Link>}><p><strong>{words.empty}</strong></p><p>{maybePlaced ? words.maybePlaced : words.emptyHow}</p></Empty>
      </div>
    );
  }
  const { writing } = address;
  return (
    <div className="page checkout">
      <PageHead title={words.title} />
      <div ref={form} className="checkout-in">
        <div className="checkout-who">
          <section aria-labelledby="who">
            <h2 id="who">{words.person}</h2>
            {kept && <p>{words.kept}</p>}
            <div className="two"><Field {...person.field('first_name')} /><Field {...person.field('last_name')} /></div>
            <Field {...person.field('phone')} />
          </section>

          <section aria-labelledby="where">
            <h2 id="where">{words.address}</h2>
            {address.state === 'failed' && <Failed onRetry={address.retry}>{words.addressesFailed}</Failed>}
            {address.state === 'loading' && <Waiting rows={2} />}
            {address.saved.length > 0 && (
              <fieldset className="choices" aria-describedby={address.problem ? 'where-wrong' : undefined}>
                <legend className="sr">{words.address}</legend>
                {address.saved.map(({ id, street, city, country, control }) => <Choice key={id} {...control} title={<bdi>{street}</bdi>}><span><bdi>{city}</bdi>{t('، ', ', ')}<bdi>{country}</bdi></span></Choice>)}
                <Choice {...address.another} title={words.newAddress} />
              </fieldset>
            )}
            {address.problem && <p className="field-error" id="where-wrong" role="alert">{address.problem}</p>}
            {writing && <NewAddress {...writing} />}
          </section>

          <section aria-labelledby="how">
            <h2 id="how">{SHIPPING[lang].method}</h2>
            <p><strong>{terms.shipping}</strong></p>
            {terms.courier && <p>{terms.courier}</p>}
          </section>
        </div>

        {order.facts ? <Bill facts={order.facts} /> : <aside className="bill checkout-bill">{order.state === 'failed' ? <Failed onRetry={order.retry}>{words.orderFailed}</Failed> : <Waiting rows={3} />}</aside>}

        <section className="checkout-pay" aria-labelledby="pay">
          <h2 id="pay">{words.payment}</h2>
          {terms.abroad && <p>{terms.abroad}</p>}
          {terms.payment && <><p><strong><bdi>{terms.payment.name}</bdi></strong></p><p>{terms.payment.how}</p></>}
          <Words {...note} rows={2} className="checkout-note" />
          {stopped && <Stopped facts={stopped} />}
          {newPrices && (
            <div className="checkout-review">
              <p>{newPrices.text}</p>
              <label className="tick"><input type="checkbox" {...newPrices.control} /><span>{newPrices.label}</span></label>
            </div>
          )}
          {problem && <p className="field-error" role="alert">{problem}</p>}
          <button type="button" className="solid checkout-place" onClick={() => void confirm()} aria-disabled={confirming || !ready} aria-describedby={first ? waits : undefined}>{confirmLabel}</button>
          {first && <p id={waits} className="fine">{first}</p>}
        </section>
      </div>
    </div>
  );
}

function NewAddress({ country, field, save, saving, saveLabel, saveControl, problem }: NonNullable<ReturnType<typeof useCheckout>['address']['writing']>) {
  const { lang } = useLang();
  return (
    <div className="checkout-address">
      <div className="two">
        <Select {...country}>
          <option value="" disabled>{ADDRESS_FIELD_WORDS[lang].chooseCountry}</option>
          {countries(lang).map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
        </Select>
        {(['city', 'street', 'zip_code'] as const).map((name) => <Field key={name} {...field(name)} />)}
      </div>
      {problem && <p className="field-error" role="alert">{problem}</p>}
      <button type="button" className="outline" ref={saveControl} onClick={() => void save()} aria-disabled={saving}>{saveLabel}</button>
    </div>
  );
}

function Bill({ facts: { products, units, before, discount, total } }: { facts: ToOrder }) {
  const { lang } = useLang();
  const words = CHECKOUT[lang];
  return (
    <aside className="bill checkout-bill" aria-labelledby="bill">
      <h2 id="bill">{words.order}</h2>
      <div className="bill-lines" role="group" aria-label={words.products} tabIndex={0}>
        <ul>
          {products.map(({ id, name, picture, quantity, each, sum, soldOut, overLimit, atLimit }) => (
            <li key={id} className="bill-line">
              <span className="bill-picture">{picture && <img src={picture} alt="" onError={hideBroken} width={64} height={80} />}</span>
              <div>
                <p className="bill-name"><bdi>{name}</bdi></p>
                <p className="fine">{words.quantity}: <bdi>{quantity}</bdi>{each !== null && <> · <Money amount={each} /> {words.each}</>}{soldOut && <> · {soldOut}</>}</p>
                {(overLimit ?? atLimit) && <p className="bill-note"><Linked of={overLimit ?? atLimit!} /></p>}
              </div>
              {sum !== null && <strong><Money amount={sum} /></strong>}
            </li>
          ))}
        </ul>
      </div>
      <dl>
        <div><dt>{counted(units, lang, PIECES, ['product', 'products'])}</dt><dd>{before !== null && <Money amount={before} />}</dd></div>
        {discount !== null && <div><dt>{words.discount}</dt><dd><Money amount={-discount} /></dd></div>}
        <div className="bill-total"><dt>{words.total}</dt><dd><Money amount={total} /></dd></div>
      </dl>
    </aside>
  );
}

function Stopped({ facts: { title, products, ways, toCart } }: { facts: Facts }) {
  return (
    <div className="checkout-stopped" role="alert">
      <h3>{title}</h3>
      <ul>{products.map(({ key, name, limit }) => <li key={key}><bdi>{name}</bdi>{limit && <>. {limit}</>}</li>)}</ul>
      {ways.map((way, at) => <p key={at}><Linked of={way} /></p>)}
      <Link className="outline" to={toCart.to}>{toCart.text}</Link>
    </div>
  );
}
