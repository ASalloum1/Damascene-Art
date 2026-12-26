import { useEffect, useRef, useState } from 'react';
import { ArrowLeft } from 'lucide-react';
import { useDesk } from './deskContext.js';
import { label } from './labels.js';
import { ProductPhoto } from './ProductLine.jsx';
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

/** Whether a task still waits for the shop to prepare it. */
export const waits = (task) => task.status === 'reserved' && !task.order_cancelled;

/** The tasks as they are worked: those that wait for the shop first, the oldest of them on top, as on the home (#404). */
export function inTurn(tasks) {
  const since = (task) => Date.parse(task.reserved_at) || 0;
  const waiting = tasks.filter(waits).sort((a, b) => since(a) - since(b) || a.id - b.id);
  return [...waiting, ...tasks.filter((task) => !waits(task)).sort((a, b) => b.id - a.id)];
}

/**
 * D keeps the queue of tasks beside the open one. On a phone the two panes are sequential.
 *
 * @param rows — the tasks under the filter; `all` holds every task, for the open one that has just left the filter
 */
export function Queue({ rows, all, selected, select, close, details }) {
  const { t, english, query } = useDesk();
  const lang = english ? 'en' : 'ar';
  const filter = `${query.status ?? ''}|${query.q ?? ''}`;
  const [open, setOpen] = useState({ filter, id: null });
  const tasks = inTurn(rows);
  // The open task stays open after it is handed over, though it leaves its place in the queue. Another filter starts again.
  const active = selected ?? (open.filter === filter ? all.find((task) => task.id === open.id) : null) ?? tasks[0];
  if (active && (open.id !== active.id || open.filter !== filter)) setOpen({ filter, id: active.id });
  const following = tasks.find((task) => waits(task) && task.id !== active.id);
  const activeId = active?.id;

  // «التالي» goes away with the task it stood in, so the task it opens takes the focus.
  const sheet = useRef(null);
  const [movedTo, setMovedTo] = useState(null);

  useEffect(() => {
    document.getElementById(`queue-${activeId}`)?.scrollIntoView({ block: 'nearest' });
    if (movedTo !== null && movedTo === activeId) sheet.current?.querySelector('article')?.focus();
  }, [activeId, movedTo]);

  function openNext() {
    setMovedTo(following.id);
    select(following);
  }

  return (
    <div className="dispatch-desk" data-open={Boolean(selected)}>
      <nav className="dispatch-queue" aria-label={t('قائمة الطلبات', 'Order queue')}>
        {tasks.map((task) => {
          const age = waits(task) ? ageOf(task.reserved_at, new Date(), lang) : null;
          return (
            <div key={task.id} id={`queue-${task.id}`} className="queue-entry" data-current={task === active}>
              <ProductPhoto item={task} />
              <button className="queue-select" aria-current={task === active} onClick={() => { setMovedTo(null); select(task); }}>
                <span className="queue-top">
                  <bdi dir="ltr">{task.order_number}</bdi>
                  {age ? <span className="queue-age" data-late={age.late}>{age.text}</span> : null}
                </span>
                <strong>
                  <bdi>{task.product_name}</bdi>
                </strong>
                <span className="queue-foot">
                  <span>{countWords('piece', task.quantity, lang)}</span>
                  <span className="od-status" data-status={task.status}>{label(t, task.status)}</span>
                </span>
              </button>
            </div>
          );
        })}
      </nav>
      <div className="dispatch-sheet" data-record-pane ref={sheet}>
        <Back close={close} />
        {details(active, following ? { name: following.product_name, open: openNext } : null)}
      </div>
    </div>
  );
}
