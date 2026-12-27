import { useCallback, useEffect, useId, useRef } from 'react';
import { ArrowLeft, Check, CircleCheck } from 'lucide-react';
import { countWords } from '../countWords.mjs';
import { formatNum } from '../dailyWorkbenchHelpers.mjs';
import { isTaskEdited } from '../taskDrafts.mjs';
import look from '../tabLook.module.css';
import Button from '../ui/Button.jsx';
import Thumb from '../ui/Thumb.jsx';
import { useHome } from './homeContext.js';
import { ageOf, blocksOf, oldestSince, orderOf, thingsIn, totalOf, withFinished } from './homeModel.mjs';
import TaskForm from './TaskForm.jsx';
import { taskText } from './taskText.jsx';
import s from './Home.module.css';

/** «28 عملاً بانتظارك» and since when, or that nothing waits: the first line of every home. */
export function Verdict({ role, groups }) {
  const { lang, t, now } = useHome();
  const total = totalOf(groups);
  const age = ageOf(oldestSince(groups), now, lang);
  if (total === 0) {
    return (
      <div className={s.verdict} data-clear="">
        <CircleCheck size={28} strokeWidth={1.5} aria-hidden="true" />
        <h2>{t('كل شيء تمام', 'All is well')}</h2>
        <p>{role === 'admin' ? t('لا فروقات ولا طلبات تنتظر قرارك', 'No differences and no requests wait for you') : t('لا عمل ينتظرك الآن', 'Nothing waits for you now')}</p>
      </div>
    );
  }
  return (
    <div className={s.verdict}>
      <h2 id="home-work">
        {role === 'admin'
          ? t(`${countWords('matter', total, 'ar')} بحاجة لمتابعتك`, `${countWords('matter', total, 'en')} for you to follow up`)
          : t(`${countWords('task', total, 'ar')} بانتظارك`, `${countWords('task', total, 'en')} waiting for you`)}
      </h2>
      {age && !age.fresh ? <p data-late={age.late || undefined}>{t(`أقدمها ${age.text}`, `Oldest: ${age.text.toLowerCase()}`)}</p> : null}
    </div>
  );
}

/** Shows one kind of work at a time. Its numbers are all that waits, not the few rows on the page. */
export function KindFilter({ groups, value, onChange }) {
  const { lang, t } = useHome();
  if (groups.length < 2) return null;
  const chip = (id, name, count) => (
    <button key={id} type="button" className={look.chip} aria-pressed={value === id} onClick={() => onChange(id)}>
      <span>{name}</span><span className={look.chipCount}>{formatNum(count)}</span>
    </button>
  );
  return (
    <div className={s.chips} role="group" aria-label={t('تصفية الأعمال', 'Filter the work')}>
      {chip('all', t('الكل', 'All'), totalOf(groups))}
      {groups.map((group) => chip(group.key, group.chip[lang === 'en' ? 1 : 0], group.total))}
    </div>
  );
}

/** One kind of work: its name and true count, its oldest rows, and the way to the rest of them. */
export function WorkGroup({ group, first, work }) {
  const { lang, t, open } = useHome();
  const id = useId();
  const blocks = blocksOf(group);
  const leading = blocks.findIndex(({ rows }) => rows.some(waits));
  return (
    <section className={s.group} aria-labelledby={id} data-urgent={group.urgent}>
      <h3 id={id} className={s.groupHead}>
        <span>{lang === 'en' ? group.en : group.ar}</span>
        <span className={`${s.count} centred-digits`}>{formatNum(group.total)}</span>
      </h3>
      <ul className={s.rows}>
        {blocks.map(({ id: thing, rows }, index) => {
          const Block = group.orders ? OrderRows : WorkRow;
          return <Block key={thing} rows={rows} lead={first && index === leading} work={work} />;
        })}
      </ul>
      {group.more > 0 ? (
        <button type="button" className={s.more} data-testid={`home-more-${group.key}`} onClick={() => open(...group.page)}>
          <span>{t(`عرض الكل، بقي ${formatNum(group.more)}`, `See all, ${formatNum(group.more)} more`)}</span>
          <ArrowLeft size={14} aria-hidden="true" />
        </button>
      ) : null}
    </section>
  );
}

/**
 * One order: its products under its number, or its only product as a row that says the number itself. Each product is
 * handed over by itself, so each keeps its own button.
 */
function OrderRows({ rows, lead, work }) {
  const { lang, now } = useHome();
  const id = useId();
  const tasks = rows.map((row) => row.task);
  const age = ageOf(oldestSince([{ tasks: rows.filter(waits).map((row) => row.task) }]), now, lang);
  const several = rows.length > 1;
  const next = rows.findIndex(waits);
  return (
    <li className={s.order} data-several={several || undefined} data-testid="home-order">
      {several ? (
        <h4 id={id} className={s.orderHead}>
          <span className={s.meta}>
            <span className={s.orderNumber}><bdi dir="ltr" translate="no">{orderOf(tasks[0])}</bdi></span>
            <span>{countWords('product', rows.length, lang)}</span>
          </span>
          {age ? <span className={s.age} data-late={age.late || undefined}>{age.text}</span> : null}
        </h4>
      ) : null}
      <ul className={s.rows} aria-labelledby={several ? id : undefined}>
        {rows.map((row, index) => <WorkRow key={row.task.id} rows={[row]} lead={lead && index === next} work={work} inOrder={several} />)}
      </ul>
    </li>
  );
}

/** @param inOrder — the row stands under its order's number, which says the number and the age for all of its rows */
function WorkRow({ rows: [{ task, at, done, kept, canUndo }], lead, work, inOrder = false }) {
  const { imageUrl, lang, now, open, t } = useHome();
  const formId = useId();
  const text = taskText(task, lang);
  const age = ageOf(task.since, now, lang);
  const busy = work.pending === task.id;
  const expanded = work.openId === task.id && !done;
  const openRecord = () => open(task.destination, task.options);
  const button = useRef(null);
  const opener = useRef(null); // of the fields, where the row's own button is a press
  const wasExpanded = useRef(false);
  const close = t('إغلاق', 'Close');
  const label = kept ? t('تراجع', 'Undo') : done ? text.done : expanded && !text.less ? close : text.action;
  // Many rows have the same button: a screen reader hears whose it is.
  const named = (words) => [words, text.title, text.reference].filter(Boolean).join(t('، ', ', '));

  useEffect(() => {
    // The fields went away with the focus in them. Closed, their opener takes it; sent, the row's button, which hands it to the next row.
    if (wasExpanded.current && !expanded && document.activeElement === document.body) (opener.current ?? button.current)?.focus({ preventScroll: true });
    wasExpanded.current = expanded;
  }, [expanded]);

  function act(event) {
    // The second press of a double press must not take back what the first one did.
    if (event.detail > 1 && (kept || text.how === 'press')) return;
    if (kept) work.undo(task);
    else if (text.how === 'press') work.act(task, task.action_payload, at);
    else if (text.how === 'form') work.toggle(task.id);
    else if (text.how === 'audit') work.audit(task.action_payload.store_id);
    else openRecord();
  }

  const answer = kept && !canUndo ? null : (
    <Button
      size="sm"
      variant={lead && !done && !work.openId ? 'primary' : 'outline'}
      className={s.act}
      icon={done && !kept ? Check : undefined}
      loading={busy && !expanded}
      // It answers for all of the pieces, so it is off while the fields ask for a number.
      disabled={expanded && Boolean(text.less)}
      aria-disabled={(done && !kept) || undefined}
      aria-expanded={text.how === 'form' && !done ? expanded : undefined}
      aria-controls={expanded && !text.less ? formId : undefined}
      aria-label={named(label)}
      ref={button}
      data-act=""
      data-testid={`dashboard-task-item-${task.item_id}`}
      onClick={done && !kept ? undefined : act}
    >
      {label}
    </Button>
  );

  return (
    <li className={s.row} data-done={done || undefined} data-kept={kept || undefined} data-row={task.id} data-testid={`dashboard-task-${task.key}`}>
      <Thumb className={s.photo} src={task.image && imageUrl(task.image)} glyph={text.glyph} />
      <div className={s.what}>
        <button type="button" className={s.title} data-testid={`open-task-detail-${task.item_id}`} onClick={openRecord}><bdi>{text.title}</bdi></button>
        <p className={s.meta}>
          {text.amount ? <span className={text.strong ? s.strong : undefined}>{text.amount}</span> : null}
          {text.about ? <span><bdi>{text.about}</bdi></span> : null}
          {text.reference && !inOrder ? <span><bdi dir="ltr" translate="no">{text.reference}</bdi></span> : null}
        </p>
      </div>
      {kept ? <span className={s.handed}><Check size={16} aria-hidden="true" />{text.done}</span>
        : age && !inOrder ? <span className={s.age} data-late={age.late || undefined}>{age.text}</span> : null}
      {text.less ? (
        <div className={s.pair}>
          {done ? null : (
            <Button size="sm" variant="outline" ref={opener} disabled={busy && !expanded} aria-expanded={expanded} aria-controls={expanded ? formId : undefined}
              aria-label={named(expanded ? close : text.less)} onClick={() => work.toggle(task.id)}>
              {expanded ? close : text.less}
            </Button>
          )}
          {answer}
        </div>
      ) : answer}
      {expanded ? <TaskForm id={formId} task={task} onClose={() => work.toggle(task.id)} drafts={work.drafts} onType={work.type} busy={busy} onAction={(sent, payload) => work.act(sent, payload, at)} /> : null}
    </li>
  );
}

const HOLD_MS = 4000;
const waits = (row) => !row.done;

/**
 * The rows of every group, with finished rows left in their place for a moment: the list never moves under a pointer
 * that is about to press again. They go after four seconds, or once the pointer has left the list. A hand-over stays as
 * long as the page is open: its row says that it went, and takes it back while `handed_over` still names it (ADR 0064).
 */
export function useWorkRows(groups, workbench, finished, release) {
  const box = useRef(null);
  const inside = useRef(false);
  const waiting = finished.some((item) => !item.released && !item.kept);

  const letGo = useCallback(() => {
    // The keyboard goes on with the next row, not from the top of the page.
    const held = document.activeElement?.closest('[data-done]:not([data-kept])');
    if (held) {
      const left = [...box.current.querySelectorAll('[data-row]:not([data-done]) [data-act]')];
      (left.find((button) => held.compareDocumentPosition(button) & Node.DOCUMENT_POSITION_FOLLOWING) ?? left.at(-1))?.focus({ preventScroll: true });
    }
    release();
  }, [release]);

  useEffect(() => {
    if (!waiting) return undefined;
    const timer = setInterval(() => { if (!inside.current) letGo(); }, HOLD_MS);
    return () => clearInterval(timer);
  }, [waiting, letGo]);

  const shown = groups.map((group) => {
    const rows = withFinished(group, workbench, finished);
    // An order is done once none of its products waits.
    return { ...group, rows, total: group.more + thingsIn(group, rows.filter(waits).map((row) => row.task)) };
  });
  return {
    groups: shown.filter((group) => group.total > 0 || group.rows.length > 0),
    boxProps: {
      ref: box,
      onPointerEnter: () => { inside.current = true; },
      onPointerLeave: () => { inside.current = false; if (waiting) letGo(); },
    },
  };
}

export const editedWork = (groups, drafts) => groups.some((group) => group.tasks.some((task) => isTaskEdited(drafts, task)));
