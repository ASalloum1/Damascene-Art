import { Bar, CartesianGrid, ComposedChart, Line, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { axisAmounts, chartRows, moneyOf, monthTicks, outMoneyOf, pointName, tickName } from './overviewModel.mjs';
import Change from './Change.jsx';
import s from './TrendChart.module.css';

const INK = { fontSize: 12, fill: 'var(--wb-ink-muted)' };
// Only for a pointer that can rest on a bar first: a finger's first touch shows the amounts, it does not open the day.
const canPointAndPress = () => window.matchMedia('(hover: hover)').matches;

function Reading({ active, payload, points, step, to, english }) {
  const point = active && payload?.length ? points[payload[0].payload.index] : null;
  if (!point) return null;
  const say = (ar, en) => (english ? en : ar);
  const line = (key, amount, name) => (
    <div key={key}><dt><i data-key={key} />{name}</dt><dd><bdi dir="ltr">{amount}</bdi></dd></div>
  );
  return (
    <div className={s.reading} dir={english ? 'ltr' : 'rtl'}>
      <dl>
        {point.key ? line('now', moneyOf(point.sales_amount), pointName(step, point.key, to, english)) : null}
        {Number(point.refunds_amount) ? line('refunds', outMoneyOf(point.refunds_amount), say('مردود', 'Refunded')) : null}
        {point.before_key ? line('before', moneyOf(point.before_sales_amount), pointName(step, point.before_key, point.before_key, english)) : null}
      </dl>
      {point.change?.percent != null ? <p><Change change={point.change} english={english} /> {say('في الصافي', 'in net sales')}</p> : null}
    </div>
  );
}

/**
 * The sales of a period as bars, the days before them as a line, and what was refunded under the line. The arrow keys
 * walk from point to point; the table under the chart has the same amounts.
 *
 * @param {Array<object>} points, @param {'hour'|'day'|'week'} step — from the server
 * @param {string} to — the period's last day
 * @param {string} name — what the chart shows, for the reader
 * @param {number} [top] — the highest amount of the axis, so charts side by side share one scale
 * @param {boolean} [small] — no amounts at the side: a small chart beside others
 * @param {function} [onOpen] — takes the point that was pressed
 * @param {{ width: number, height: number }} [fixed] — for paper, which has no box to fill
 */
export default function TrendChart({ points, step, to, name, english, top, small = false, onOpen, fixed }) {
  const rows = chartRows(points);
  const hasRefunds = !small && rows.some((row) => row.refunds);
  const hasBefore = rows.some((row) => row.before !== null);
  // Under the line there is only as much room as the refunds need; the amounts at the side are of the sales.
  const amounts = axisAmounts(top ?? Math.max(...rows.flatMap((row) => [row.sales ?? 0, row.before ?? 0])));
  const lowest = hasRefunds ? Math.min(...rows.map((row) => row.refunds)) : 0;
  const months = monthTicks(step, points);
  const open = onOpen && ((state) => {
    const point = points[Number(state?.activeTooltipIndex)];
    if (point?.key && canPointAndPress()) onOpen(point);
  });
  const chart = (
    <ComposedChart
      data={rows} stackOffset="sign" margin={small ? { top: 4, right: 0, bottom: 0, left: 0 } : { top: 8, right: 4, bottom: 0, left: 4 }}
      barCategoryGap="18%" onClick={open} aria-label={name} {...fixed}
    >
      {small ? null : <CartesianGrid vertical={false} syncWithTicks stroke="var(--wb-border)" />}
      <XAxis
        dataKey="index" reversed={!english} ticks={months} interval={months ? 'equidistantPreserveStart' : 'preserveStartEnd'} minTickGap={small ? 24 : 10} height={small ? 24 : 26}
        tickLine={false} axisLine={false} tick={INK} tickMargin={6}
        tickFormatter={(index) => tickName(step, points[index]?.key ?? points[index]?.before_key, points.length, english)}
      />
      <YAxis
        hide={small} orientation={english ? 'left' : 'right'} width="auto" ticks={amounts} tickLine={false} axisLine={false} tick={INK}
        tickFormatter={(amount) => moneyOf(amount)} domain={[lowest, top ?? amounts.at(-1)]}
      />
      {fixed ? null : (
        <Tooltip
          content={<Reading points={points} step={step} to={to} english={english} />} cursor={{ fill: 'var(--color-gold-alpha-20)' }}
          isAnimationActive={false} allowEscapeViewBox={{ x: false, y: true }} wrapperStyle={{ zIndex: 3 }}
        />
      )}
      <Bar dataKey="sales" stackId="day" fill="var(--color-main)" maxBarSize={24} radius={[4, 4, 0, 0]} isAnimationActive={false} />
      {hasRefunds ? <Bar dataKey="refunds" stackId="day" fill="var(--color-red)" maxBarSize={24} radius={[4, 4, 0, 0]} isAnimationActive={false} /> : null}
      <ReferenceLine y={0} stroke="var(--wb-border-strong)" />
      {/* The line has a rim of the page's colour, so it stays in sight where it crosses a bar. */}
      {hasBefore ? <Line dataKey="before" stroke="var(--wb-surface)" strokeWidth={small ? 4 : 6} dot={false} activeDot={false} isAnimationActive={false} tooltipType="none" /> : null}
      {hasBefore ? <Line dataKey="before" stroke="var(--color-field-border)" strokeWidth={2} dot={points.length < 3 ? { r: 4 } : false} activeDot={{ r: 4, fill: 'var(--color-field-border)', stroke: 'var(--wb-surface)', strokeWidth: 2 }} isAnimationActive={false} /> : null}
    </ComposedChart>
  );
  // Recharts lays out from the left: the box stays that way and the axes turn for Arabic.
  return (
    <div className={s.chart} dir="ltr" data-small={small || undefined} data-opens={onOpen ? '' : undefined}>
      {fixed ? chart : <ResponsiveContainer width="100%" height="100%">{chart}</ResponsiveContainer>}
    </div>
  );
}

/** The names of what is drawn. */
export function TrendKeys({ now, before, refunds, english }) {
  const say = (ar, en) => (english ? en : ar);
  return (
    <div className={s.keys} aria-hidden="true">
      <span><i data-key="now" />{now}</span>
      {before ? <span><i data-key="before" />{before}</span> : null}
      {refunds ? <span><i data-key="refunds" />{say('مبالغ مردودة', 'Refunds')}</span> : null}
    </div>
  );
}
