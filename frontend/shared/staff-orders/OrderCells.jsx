import { useDesk } from './deskContext.js';
import { foundFor, label, locationLabel, piecesOf, placesOf, stateOf, toIsoDay } from './labels.js';
import Thumb from '../ui/Thumb.jsx';
import { fullDateText, timeText } from '../staffDateTime.mjs';

// What a row of the two lists of orders is made of: the admin's register and the online manager's table (#272, #404).

export function productNames(t, row) {
  return (row.items ?? []).map((item) => item.product_name).filter(Boolean).join(t('، ', ', '));
}

export function FirstPhoto({ row }) {
  const { catalog } = useDesk();
  const item = row.items?.[0];
  if (!item) return null;
  const product = catalog.get(item.product_id ?? item.product_name);
  return <Thumb size={32} src={item.image ?? item.product_image ?? product?.image ?? product?.images?.[0]} />;
}

/** The hour of an order from today, the day of an older one. The whole moment stands in the opened order. */
export function OrderWhen({ row }) {
  const { english } = useDesk();
  const at = row.date ?? row.placed_at;
  const today = toIsoDay(at) === toIsoDay(new Date());
  return <time dateTime={at}><bdi>{today ? timeText(at, english) : fullDateText(at)}</bdi></time>;
}

/** The state of an order and, while it is being prepared, the place that holds it. */
export function OrderState({ row, wanted }) {
  const { t } = useDesk();
  const state = stateOf(row);
  const other = foundFor(row, wanted);
  const held = other ?? state;
  const places = placesOf(row, ['shortage', 'in_transit'].includes(held) ? held : 'reserved').map((name) => locationLabel(t, name));
  const cancelledOnTheWay = state === 'cancelled' && piecesOf(row).some((piece) => piece.status === 'in_transit');
  const more = cancelledOnTheWay
    ? t('قطعه بالطريق', 'pieces on the way')
    : ['new', 'processing', 'shortage', 'in_transit'].includes(state) && places.length
      ? `${other ? `${label(t, other)}: ` : ''}${places.join(t('، ', ', '))}`
      : null;
  return (
    <span className="od-status" data-status={state}>
      <span>{label(t, state)}</span>
      {more ? <small title={more}><bdi>{more}</bdi></small> : null}
    </span>
  );
}
