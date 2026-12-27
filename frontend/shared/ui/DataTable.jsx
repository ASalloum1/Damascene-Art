import { ArrowDown, ArrowUp, ChevronFirst, ChevronLast, ChevronLeft, ChevronRight, ChevronsUpDown, Package } from 'lucide-react';
import { pressedRow } from '../pressedRow.mjs';
import EmptyState from './EmptyState.jsx';
import { toLatinNum } from './latin.mjs';
import c from './controls.module.css';
import t from './table.module.css';

const PAGE_SIZE_OPTIONS = [10, 25, 50];
const look = (column) => (column.end ? t.end : column.edge ? t.edge : column.fit ? t.fit : undefined);

/**
 * DataTable — the one table of the staff apps: sorting, choosing rows and pages.
 *
 * @param {Array<{key, label, sortable?, render?, end?, edge?, fit?, width?, hideLabel?}>} headers — `end` for amounts and counts:
 *   their last digits stand under each other; `edge` for the buttons of a row, at the row's end; `fit` for a column no wider
 *   than what is in it; `width` for the share of the first column, so the gaps between the others stay even;
 *   `hideLabel` keeps the
 *   column's name for screen readers only
 * @param {Array<object>} rows
 * @param {function} [onSort] — (key, direction)
 * @param {boolean} [loading=false] — rows of grey lines
 * @param {ReactNode} [emptyState]
 * @param {boolean} [selectable=false]
 * @param {Array<string>} [selected=[]]
 * @param {function} [onSelectChange] — (selectedIds)
 * @param {function} [onOpen] — (row): a press anywhere on the row opens its record, as the button in its first cell does
 * @param {{ page, pageSize, total, onPageChange, onPageSizeChange }?} pagination
 */
export default function DataTable({
  headers = [],
  rows = [],
  onSort,
  sortKey,
  sortDirection = 'asc',
  loading = false,
  emptyState,
  selectable = false,
  selected = [],
  onSelectChange,
  onOpen,
  pagination,
  lang,
}) {
  const english = lang === 'en';
  const chosen = new Set(selected);
  const allChosen = rows.length > 0 && rows.every((row) => chosen.has(row.id));
  const someChosen = rows.some((row) => chosen.has(row.id));

  function chooseAll(event) {
    const ids = rows.map((row) => row.id);
    onSelectChange?.(event.target.checked ? [...new Set([...selected, ...ids])] : selected.filter((id) => !ids.includes(id)));
  }
  function chooseRow(id, checked) {
    onSelectChange?.(checked ? [...selected, id] : selected.filter((other) => other !== id));
  }
  const sort = (key) => onSort?.(key, sortKey === key && sortDirection === 'asc' ? 'desc' : 'asc');

  let body;
  if (loading) {
    body = Array.from({ length: 6 }, (_, row) => (
      <tr key={row}>
        {selectable ? <td className={t.check} /> : null}
        {headers.map((column, index) => (
          <td key={column.key}><div className={`${t.skeleton} skeleton-shimmer`} style={{ inlineSize: `${40 + ((row * 17 + index * 31) % 45)}%` }} /></td>
        ))}
      </tr>
    ));
  } else if (rows.length === 0) {
    body = (
      <tr className={t.blank}>
        <td colSpan={headers.length + (selectable ? 1 : 0)}>
          {emptyState || (
            <EmptyState
              icon={Package}
              title={english ? 'Nothing here yet' : 'لا شيء هنا بعد'}
            />
          )}
        </td>
      </tr>
    );
  } else {
    body = rows.map((row, index) => (
      <tr key={row.id || index} data-selected={chosen.has(row.id) || undefined}
        onClick={onOpen ? (event) => { if (pressedRow(event)) onOpen(row); } : undefined}>
        {selectable ? (
          <td className={t.check}>
            <input type="checkbox" checked={chosen.has(row.id)} onChange={(event) => chooseRow(row.id, event.target.checked)}
              aria-label={english ? `Select row ${index + 1}` : `تحديد الصف ${toLatinNum(index + 1)}`} />
          </td>
        ) : null}
        {headers.map((column) => (
          <td key={column.key} className={look(column)}>
            {column.render ? column.render(row[column.key], row) : row[column.key] ?? '—'}
          </td>
        ))}
      </tr>
    ));
  }

  return (
    <div className={t.card}>
      <div className={t.scroll}>
        <table className={`${t.table} ${t.sticky} ${onOpen && rows.length && !loading ? t.opens : ''}`}>
          <thead>
            <tr>
              {selectable ? (
                <th className={t.check}>
                  <input type="checkbox" checked={allChosen} ref={(box) => { if (box) box.indeterminate = someChosen && !allChosen; }}
                    onChange={chooseAll} aria-label={english ? 'Select all' : 'تحديد الكل'} />
                </th>
              ) : null}
              {headers.map((column) => {
                const on = sortKey === column.key;
                const Arrow = on ? (sortDirection === 'asc' ? ArrowUp : ArrowDown) : ChevronsUpDown;
                return (
                  <th key={column.key} scope="col" className={look(column)} style={column.width ? { inlineSize: column.width } : undefined}
                    aria-sort={on ? (sortDirection === 'asc' ? 'ascending' : 'descending') : undefined}>
                    {column.sortable
                      ? <button type="button" className={t.sort} data-on={on} onClick={() => sort(column.key)}>{column.label}<Arrow size={14} aria-hidden="true" /></button>
                      : column.hideLabel ? <span className="visually-hidden">{column.label}</span> : column.label}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>{body}</tbody>
        </table>
      </div>
      {pagination?.total > 0 ? <Pages {...pagination} english={english} /> : null}
    </div>
  );
}

/** The foot of a list that comes in pages; also under a list that draws its own rows. */
export function Pages({ page, pageSize, total, onPageChange, onPageSizeChange, english }) {
  const last = Math.max(1, Math.ceil(total / pageSize));
  const from = Math.min((page - 1) * pageSize + 1, total);
  const to = Math.min(page * pageSize, total);
  const turn = (target, Icon, name, off) => (
    <button type="button" className={c.icon} onClick={() => onPageChange?.(target)} disabled={off} aria-label={name}>
      <Icon size={18} strokeWidth={1.75} className={t.turn} aria-hidden="true" />
    </button>
  );
  return (
    <div className={t.foot}>
      <span>
        {english ? 'Showing ' : 'عرض '}<strong>{toLatinNum(from)}</strong>{english ? ' to ' : ' إلى '}<strong>{toLatinNum(to)}</strong>
        {english ? ' of ' : ' من '}<strong>{toLatinNum(total)}</strong>
      </span>
      {/* With one short page there is nothing to turn. */}
      {total > PAGE_SIZE_OPTIONS[0] ? (
        <div className={t.pager}>
          <label>
            <span className={t.rowsWord}>{english ? 'Rows per page:' : 'صفوف في الصفحة:'}</span>
            <select value={pageSize} onChange={(event) => onPageSizeChange?.(Number(event.target.value))} aria-label={english ? 'Rows per page' : 'عدد الصفوف في الصفحة'}>
              {PAGE_SIZE_OPTIONS.map((size) => <option key={size} value={size}>{toLatinNum(size)}</option>)}
            </select>
          </label>
          {turn(1, ChevronFirst, english ? 'First page' : 'الصفحة الأولى', page <= 1)}
          {turn(page - 1, ChevronLeft, english ? 'Previous page' : 'الصفحة السابقة', page <= 1)}
          <span className={t.pageOf}>{toLatinNum(page)} {english ? 'of' : 'من'} {toLatinNum(last)}</span>
          {turn(page + 1, ChevronRight, english ? 'Next page' : 'الصفحة التالية', page >= last)}
          {turn(last, ChevronLast, english ? 'Last page' : 'الصفحة الأخيرة', page >= last)}
        </div>
      ) : null}
    </div>
  );
}
