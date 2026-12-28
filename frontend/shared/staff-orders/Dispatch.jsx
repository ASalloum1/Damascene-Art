import { useEffect, useRef, useState } from 'react';
import { ArrowLeft } from 'lucide-react';
import { useDesk } from './deskContext.js';
import { label, waits } from './labels.js';
import { photoOf } from './ProductLine.jsx';
import Thumb from '../ui/Thumb.jsx';
import { countWords } from '../countWords.mjs';
import { ageOf } from '../home/homeModel.mjs';

function Back({ close }) {
  const { t } = useDesk();
  return (
    <button className="dispatch-back" onClick={close}>
      <ArrowLeft size={18} aria-hidden="true" />
      {t('العودة إلى القائمة', 'Back to list')}
    </button>
  );
}

/** The tasks of each order together, in the order in which they came: one order is one thing to do (#404). */
export function byOrder(tasks) {
  const orders = new Map();
  for (const task of tasks) orders.set(task.order_number, [...(orders.get(task.order_number) ?? []), task]);
  return [...orders].map(([number, products]) => ({ number, products }));
}

/** The orders as they are worked: those that wait for the shop first, the oldest of them on top, as on the home (#404). */
export function inTurn(tasks) {
  const since = (task) => Date.parse(task.reserved_at) || 0;
  const waiting = tasks.filter(waits).sort((a, b) => since(a) - since(b) || a.id - b.id);
  return byOrder([...waiting, ...tasks.filter((task) => !waits(task)).sort((a, b) => b.id - a.id)]);
}

/** An order in the queue: its number, since when it waits, and what to take from the shelf for it. */
function QueueOrder({ order: { number, products }, current, onOpen }) {
  const { t, english, catalog } = useDesk();
  const lang = english ? 'en' : 'ar';
  const waiting = products.find(waits);
  const age = waiting ? ageOf(waiting.reserved_at, new Date(), lang) : null;
  return (
    <div id={`queue-${number}`} className="queue-entry" data-current={current}>
      <button className="queue-select" aria-current={current} onClick={onOpen}>
        <span className="queue-top">
          <bdi dir="ltr">{number}</bdi>
          {age ? <span className="queue-age" data-late={age.late}>{age.text}</span> : null}
        </span>
        {products.map((task) => (
          <span key={task.id} className="queue-product">
            <Thumb size={44} src={photoOf(catalog, task)} />
            <strong><bdi>{task.product_name}</bdi></strong>
            <span className="queue-foot">
              <span>{countWords('piece', task.quantity, lang)}</span>
              <span className="od-status" data-status={task.status}>{label(t, task.status)}</span>
            </span>
          </span>
        ))}
      </button>
    </div>
  );
}

/**
 * D keeps the queue of orders beside the open one. On a phone the two panes are sequential.
 *
 * @param rows — the tasks under the filter; `all` holds every task, for the open order that has just left the filter
 * @param selected — the task that the address names; its whole order is open
 */
export function Queue({ rows, all, selected, select, close, details }) {
  const { t, query } = useDesk();
  const filter = `${query.status ?? ''}|${query.q ?? ''}`;
  const [open, setOpen] = useState({ filter, number: null });
  const orders = inTurn(rows);
  const ofOrder = (number) => all.filter((task) => task.order_number === number).sort((a, b) => a.id - b.id);
  // The open order stays open after it is handed over, though it leaves its place in the queue. Another filter starts again.
  const kept = open.filter === filter && ofOrder(open.number).length ? open.number : null;
  const active = selected?.order_number ?? kept ?? orders[0].number;
  if (open.number !== active || open.filter !== filter) setOpen({ filter, number: active });
  const following = orders.find(({ number, products }) => number !== active && products.some(waits));

  // «التالي» goes away with the order it stood in, so the order it opens takes the focus.
  const sheet = useRef(null);
  const [movedTo, setMovedTo] = useState(null);

  useEffect(() => {
    document.getElementById(`queue-${active}`)?.scrollIntoView({ block: 'nearest' });
    if (movedTo !== null && movedTo === active) sheet.current?.querySelector('article')?.focus();
  }, [active, movedTo]);

  function press({ number, products }) {
    setMovedTo(null);
    // A second press on the open order closes it.
    select(selected?.order_number === number ? selected : products[0]);
  }

  function openNext() {
    setMovedTo(following.number);
    select(following.products[0]);
  }

  return (
    <div className="dispatch-desk" data-open={Boolean(selected)}>
      <nav className="dispatch-queue" aria-label={t('قائمة الطلبات', 'Order queue')}>
        {orders.map((order) => <QueueOrder key={order.number} order={order} current={order.number === active} onOpen={() => press(order)} />)}
      </nav>
      <div className="dispatch-sheet" data-record-pane ref={sheet}>
        <Back close={close} />
        {details(ofOrder(active), following ? { name: following.number, open: openNext } : null)}
      </div>
    </div>
  );
}
