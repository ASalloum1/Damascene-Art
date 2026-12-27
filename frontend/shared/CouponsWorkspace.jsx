// The coupons of both staff apps: the admin and the online manager hold the same rights (#59). One row for each coupon,
// those in force on top (#404); the row opens its form, and the switch on it saves at once.
import { useDeferredValue, useRef, useState } from 'react';
import { Copy, Crown, Globe, Lock, Pencil, Plus, TicketPercent, Trash2 } from 'lucide-react';
import { apiErrorMessage } from './apiErrorMessages.mjs';
import CouponCustomerField from './CouponCustomerField.jsx';
import { formatCouponValue, matchesCoupon, normalizeCouponCode } from './coupons.mjs';
import { countWords } from './countWords.mjs';
import { inlineValue } from './inlineValue.jsx';
import LoadFailure from './LoadFailure.jsx';
import { pressedRow } from './pressedRow.mjs';
import { formatCurrency } from './staffCurrency.mjs';
import PageHead from './staffShell/PageHead.jsx';
import look from './tabLook.module.css';
import ActionMenu from './ui/ActionMenu.jsx';
import Button from './ui/Button.jsx';
import ConfirmModal from './ui/ConfirmModal.jsx';
import c from './ui/controls.module.css';
import EmptyList from './ui/EmptyList.jsx';
import InputField from './ui/InputField.jsx';
import Modal from './ui/Modal.jsx';
import PageActions from './ui/PageActions.jsx';
import SearchInput from './ui/SearchInput.jsx';
import Switch from './ui/Switch.jsx';
import table from './ui/table.module.css';
import Tip from './ui/Tip.jsx';
import useCouponsWorkspace from './useCouponsWorkspace.js';
import styles from './CouponsWorkspace.module.css';

const FILTERS = ['all', 'public', 'vip'];

function CouponRow({ coupon, copy, english, toggling, onEdit, onToggle, onCopy, onDelete }) {
  const { code, uses } = coupon;
  const vip = coupon.audience === 'vip';
  const owner = vip ? <bdi>{coupon.customers?.[0]?.name}</bdi> : copy.allCustomers;
  return (
    <tr data-off={!coupon.is_active || undefined} onClick={(event) => { if (pressedRow(event)) onEdit(); }}>
      <th scope="row">
        <span className={styles.codeLine}>
          <button type="button" className={`${table.open} ${styles.code}`} onClick={onEdit} aria-label={copy.editCoupon(code)}><bdi dir="ltr">{code}</bdi></button>
          <Tip text={copy.copyCode}>
            <button type="button" className={`${c.icon} ${styles.wide}`} aria-label={copy.copyCodeOf(code)} onClick={onCopy}><Copy size={16} strokeWidth={1.75} aria-hidden="true" /></button>
          </Tip>
        </span>
        <small className={styles.narrow}><bdi>{coupon.name}</bdi></small>
        <small className={styles.narrow}>{owner}{uses ? <> · {countWords('couponUse', uses, english ? 'en' : 'ar')}</> : null}</small>
      </th>
      <td className={`${styles.wide} ${styles.name}`}><bdi>{coupon.name}</bdi></td>
      <td className={table.end}><strong className={styles.value}><bdi dir="ltr">{formatCouponValue(coupon)}</bdi></strong></td>
      <td className={styles.wide}>{owner}{vip ? <small> · VIP</small> : null}</td>
      <td className={`${table.end} ${styles.wide}`}>{uses || '—'}</td>
      <td className={`${table.end} ${styles.wide}`}>{uses ? <bdi dir="ltr">{formatCurrency(coupon.discount_given)}</bdi> : '—'}</td>
      <td className={table.fit}>
        <Switch checked={coupon.is_active} name={copy.statusSwitch(code)} states={[copy.active, copy.inactive]} busy={toggling} onChange={onToggle} />
      </td>
      <td className={table.edge}>
        <ActionMenu label={copy.actionsOf(code)} actions={[
          { label: copy.edit, icon: Pencil, onClick: onEdit },
          { label: copy.copyCode, icon: Copy, onClick: onCopy },
          { label: copy.delete, icon: Trash2, danger: true, onClick: onDelete },
        ]} />
      </td>
    </tr>
  );
}

function CouponsTable({ coupons, copy, busy, children }) {
  return (
    <div className={table.card}>
      <div className={table.scroll}>
        <table className={`${table.table} ${table.sticky} ${table.opens} ${styles.coupons}`} aria-label={copy.title} aria-busy={busy || undefined}>
          <thead>
            <tr>
              <th scope="col">{copy.columns.code}</th>
              <th scope="col" className={styles.wide}>{copy.columns.name}</th>
              <th scope="col" className={table.end}>{copy.columns.value}</th>
              <th scope="col" className={styles.wide}>{copy.columns.audience}</th>
              <th scope="col" className={`${table.end} ${styles.wide}`}>{copy.columns.uses}</th>
              <th scope="col" className={`${table.end} ${styles.wide}`}>{copy.columns.discount}</th>
              <th scope="col">{copy.columns.state}</th>
              <th scope="col"><span className="visually-hidden">{copy.columns.actions}</span></th>
            </tr>
          </thead>
          <tbody>
            {coupons ? coupons.map(children) : [0, 1, 2, 3, 4].map((row) => (
              <tr key={row}>{Array.from({ length: 8 }, (_, cell) => (
                <td key={cell} className={[1, 3, 4, 5].includes(cell) ? styles.wide : undefined}><div className={`${table.skeleton} skeleton-shimmer`} style={{ inlineSize: `${45 + ((row * 17 + cell * 31) % 45)}%` }} /></td>
              ))}</tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function CouponForm({ state, formRef }) {
  const { copy, form, errors, editing, updateField } = state;
  return (
    <form id="coupon-form" ref={formRef} data-edited={state.edited} className={styles.form} onSubmit={state.save} noValidate>
      <fieldset className={styles.set} disabled={Boolean(editing)}>
        <legend className={styles.legend}>
          {copy.audienceLabel}
          {editing ? <span className={styles.locked}><Lock size={14} strokeWidth={1.75} aria-hidden="true" />{copy.audienceLocked}</span> : null}
        </legend>
        <div className={styles.audiences}>
          {[['public', Globe], ['vip', Crown]].map(([audience, Icon]) => (
            <label key={audience} className={`${c.answer} ${styles.audience}`}>
              <input type="radio" name="coupon-audience" value={audience} checked={form.audience === audience} onChange={() => updateField('audience', audience)} />
              <Icon size={20} strokeWidth={1.75} aria-hidden="true" />
              <span><strong>{copy.filters[audience]}</strong><small>{copy.audienceHelp[audience]}</small></span>
            </label>
          ))}
        </div>
      </fieldset>

      {form.audience === 'vip' ? (
        <CouponCustomerField copy={copy} customers={state.customers} current={editing?.customers?.[0]} value={form.customerId}
          onChange={(value) => updateField('customerId', value)} error={errors.customerId} onRetry={state.loadCustomers} />
      ) : null}

      <div className={styles.pair}>
        <InputField label={copy.nameLabel} placeholder={copy.namePlaceholder} value={form.name} error={errors.name} required
          onChange={(event) => updateField('name', event.target.value)} />
        <InputField label={copy.codeLabel} placeholder="EID2026" dir="ltr" value={form.code} error={errors.code} hint={copy.codeHint} required
          onChange={(event) => updateField('code', normalizeCouponCode(event.target.value))} />
      </div>

      <div className={styles.pair}>
        <fieldset className={styles.set}>
          <legend className={styles.legend}>{copy.typeLabel}</legend>
          <div className={c.segments}>
            {['percentage', 'fixed'].map((type) => (
              <label key={type} className={`${c.segment} ${styles.type}`}>
                <input type="radio" name="coupon-type" value={type} checked={form.type === type} onChange={() => updateField('type', type)} />
                {copy.typeOptions[type]}
              </label>
            ))}
          </div>
        </fieldset>
        <InputField label={copy.valueLabel} type="number" min={form.type === 'percentage' ? '1' : '0.01'} step="0.01" max={form.type === 'percentage' ? '100' : undefined} value={form.value}
          onChange={(event) => updateField('value', event.target.value)} error={errors.value} hint={copy.valueHint[form.type]} required />
      </div>

      <label className={styles.active}>
        <input type="checkbox" checked={form.isActive} onChange={(event) => updateField('isActive', event.target.checked)} />
        {copy.activeLabel}
      </label>
      {state.formError ? <p role="alert" className={c.error}>{state.formError}</p> : null}
    </form>
  );
}

/**
 * @param {object} api — list, customers, create, update, remove
 * @param {string} [audience], [search] — the filters in the address; an unknown audience shows every coupon
 * @param {function} onFilterChange — takes the changed keys of the address: `audience`, `q`
 */
export default function CouponsWorkspace({ api, english, notify, audience, search = '', onFilterChange }) {
  const state = useCouponsWorkspace({ api, english, notify });
  const { copy, coupons, loading, loadError, editing, pendingDelete } = state;
  const filter = FILTERS.includes(audience) ? audience : 'all';
  const typed = useDeferredValue(search);
  const [toggling, setToggling] = useState(() => new Set());
  const titleRef = useRef(null);

  const found = coupons?.filter((coupon) => matchesCoupon(coupon, typed));
  const matching = (key) => (key === 'all' ? found : found?.filter((coupon) => coupon.audience === key));
  const shown = matching(filter);

  // One request per coupon: the switch stays disabled until its save and reload finish.
  async function toggle(coupon) {
    if (toggling.has(coupon.id)) return;
    setToggling((current) => new Set(current).add(coupon.id));
    try {
      await state.toggleStatus(coupon);
    } finally {
      setToggling((current) => {
        const next = new Set(current);
        next.delete(coupon.id);
        return next;
      });
    }
  }

  // After the question the focus goes back to the row's menu; a deleted row took it along, so the page's name has it then.
  const asked = useRef(null);
  function askDelete(coupon) {
    asked.current = document.activeElement;
    state.setPendingDelete(coupon);
  }
  const giveBack = () => (asked.current?.isConnected ? asked.current : titleRef.current);

  return (
    <div className={`${styles.page} page-enter`}>
      <PageHead titleRef={titleRef} />

      <div className={styles.tools}>
        <div className={styles.search}>
          <SearchInput lang={english ? 'en' : 'ar'} placeholder={copy.search} value={search} onChange={(value) => onFilterChange({ q: value || undefined })} />
        </div>
        <div className={styles.filters} role="group" aria-label={copy.filterLabel}>
          {FILTERS.map((key) => (
            <button key={key} type="button" aria-pressed={filter === key} className={look.chip} onClick={() => onFilterChange({ audience: key === 'all' ? undefined : key })}>
              {copy.filters[key]}
              <span className={look.chipCount}>{matching(key)?.length ?? '—'}</span>
            </button>
          ))}
        </div>
        <PageActions><Button icon={Plus} onClick={() => state.openForm()}>{copy.add}</Button></PageActions>
      </div>

      {loadError ? (
        <LoadFailure compact={Boolean(coupons)} title={copy.loadFailed} cause={apiErrorMessage(loadError, { lang: english ? 'en' : 'ar' })}
          onRetry={() => state.loadCoupons()} retrying={loading} />
      ) : null}

      {!coupons && loadError ? null : coupons && shown.length === 0 ? (
        <EmptyList icon={TicketPercent} english={english} filtered={coupons.length > 0 && (filter !== 'all' || Boolean(typed))}
          noMatch={!typed && filter !== 'all' ? copy.filterEmpty[filter] : copy.noMatch} onClear={() => onFilterChange({ audience: undefined, q: undefined })}
          none={copy.emptyTitle} hint={copy.emptyHint} actionLabel={copy.add} onAction={() => state.openForm()} />
      ) : (
        // While a refresh runs the rows stay on screen; aria-busy tells assistive tech they may change.
        <CouponsTable coupons={coupons && shown} copy={copy} busy={loading}>
          {(coupon) => (
            <CouponRow key={coupon.id} coupon={coupon} copy={copy} english={english} toggling={toggling.has(coupon.id)}
              onEdit={() => state.openForm(coupon)} onToggle={() => toggle(coupon)} onCopy={() => state.copyCode(coupon)} onDelete={() => askDelete(coupon)} />
          )}
        </CouponsTable>
      )}

      <Modal isOpen={state.formOpen} dir={english ? 'ltr' : 'rtl'} onClose={state.closeForm} closeLabel={copy.close} title={editing ? copy.editTitle : copy.addTitle}
        footer={(
          <>
            <Button variant="ghost" disabled={state.saving} onClick={state.closeForm}>{copy.cancel}</Button>
            <Button type="submit" form="coupon-form" loading={state.saving}>{editing ? copy.save : copy.create}</Button>
          </>
        )}>
        <CouponForm state={state} formRef={state.formRef} />
      </Modal>

      <ConfirmModal isOpen={Boolean(pendingDelete)} onClose={state.cancelDelete} onConfirm={state.confirmDelete} loading={state.deleting} focusCancel dialogProps={{ finalFocus: giveBack }}
        title={copy.deleteTitle} message={pendingDelete ? inlineValue(copy.deleteQuestion, <bdi dir="ltr">{pendingDelete.code}</bdi>) : ''}
        confirmLabel={copy.delete} cancelLabel={copy.keepCoupon} />
    </div>
  );
}
