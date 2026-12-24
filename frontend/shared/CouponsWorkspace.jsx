// The coupons screen shared by the admin and the online manager (#59: the same
// coupon rights), approved prototype variant B of #96: coupons as ticket cards
// filtered by audience, status switched on the card, delete confirmed inside
// the card, and a form that asks for the audience first.
import { inlineValue } from './inlineValue.jsx';
import { useEffect, useRef, useState } from 'react';
import { Crown, Globe, Lock, Pencil, Plus, TicketPercent, Trash2 } from 'lucide-react';
import { apiErrorMessage } from './apiErrorMessages.mjs';
import { formatCouponValue, normalizeCouponCode } from './coupons.mjs';
import useCouponsWorkspace from './useCouponsWorkspace.js';
import CouponCustomerPicker from './CouponCustomerPicker.jsx';
import LoadFailure from './LoadFailure.jsx';
import './staffSurface.css';
import look from './tabLook.module.css';
import styles from './CouponsWorkspace.module.css';

const FILTERS = ['all', 'public', 'vip'];

function StatusSwitch({ checked, label, text, pending, onToggle }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      aria-busy={pending || undefined}
      disabled={pending}
      className={`${styles.switch} ${checked ? styles.switchOn : ''} ${pending ? styles.switchPending : ''}`}
      onClick={onToggle}
    >
      <span className={styles.switchTrack} aria-hidden="true"><span className={styles.switchThumb} /></span>
      <span className={styles.switchText}>{text}</span>
    </button>
  );
}

function TicketCard({ coupon, copy, ui, confirming, deleting, toggling, onEdit, onToggle, onAskDelete, onCancelDelete, onConfirmDelete }) {
  const { Button } = ui;
  const cancelRef = useRef(null);
  const trashRef = useRef(null);
  const wasConfirming = useRef(false);
  const vip = coupon.audience === 'vip';

  // Opening the confirmation moves focus to «إبقاء الكوبون»; closing it returns
  // focus to the trash button, unless another control has already taken it.
  useEffect(() => {
    if (confirming) {
      cancelRef.current?.focus();
    } else if (wasConfirming.current) {
      const active = document.activeElement;
      if (!active || active === document.body) trashRef.current?.focus();
    }
    wasConfirming.current = confirming;
  }, [confirming]);

  function onConfirmKeyDown(event) {
    if (event.key === 'Escape' && !deleting) {
      event.stopPropagation();
      onCancelDelete();
    }
  }

  return (
    <li className={`${styles.ticket} ${coupon.is_active ? '' : styles.ticketOff}`}>
      <div className={styles.stub}>
        <bdi className={styles.stubValue}>{formatCouponValue(coupon)}</bdi>
        <span className={styles.stubType}>{copy.typeShort[coupon.type] ?? coupon.type}</span>
      </div>

      {confirming ? (
        <div className={styles.confirm} role="group" aria-label={copy.deleteTitle} onKeyDown={onConfirmKeyDown}>
          <p className={styles.confirmTitle}>{inlineValue(copy.deleteInline, <bdi dir="ltr">{coupon.code}</bdi>)}</p>
          <p className={styles.confirmHint}>{copy.deleteInlineHint}</p>
          <div className={styles.confirmActions}>
            <Button ref={cancelRef} variant="ghost" size="sm" disabled={deleting} onClick={onCancelDelete}>{copy.keepCoupon}</Button>
            <Button variant="danger" size="sm" icon={Trash2} loading={deleting} onClick={onConfirmDelete}>{copy.delete}</Button>
          </div>
        </div>
      ) : (
        <div className={styles.body}>
          <div className={styles.bodyTop}>
            <h2 className={styles.name}><bdi>{coupon.name}</bdi></h2>
            <bdi dir="ltr" className={styles.code}>{coupon.code}</bdi>
          </div>
          <p className={`${styles.audience} ${vip ? styles.audienceVip : ''}`}>
            {vip ? <Crown size={14} aria-hidden="true" /> : <Globe size={14} aria-hidden="true" />}
            {vip ? inlineValue(copy.vipCustomer, <bdi>{coupon.customers?.[0]?.name ?? ''}</bdi>) : copy.allCustomers}
          </p>
          <div className={styles.bodyFoot}>
            <StatusSwitch
              checked={coupon.is_active}
              label={copy.statusSwitch(coupon.code)}
              text={coupon.is_active ? copy.active : copy.inactive}
              pending={toggling}
              onToggle={onToggle}
            />
            <div className={styles.iconActions}>
              <button type="button" className={styles.iconBtn} aria-label={copy.editCoupon(coupon.code)} onClick={onEdit}>
                <Pencil size={16} aria-hidden="true" />
              </button>
              <button type="button" className={`${styles.iconBtn} ${styles.iconDanger}`} aria-label={copy.deleteCoupon(coupon.code)} ref={trashRef} onClick={onAskDelete}>
                <Trash2 size={16} aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>
      )}
    </li>
  );
}

/** `audience` is the filter in the address; an unknown value shows every coupon. `onAudience(key | undefined)` changes it. */
export default function CouponsWorkspace({ api, ui, english, notify, audience, onAudience }) {
  const { Button, Modal, InputField, EmptyState } = ui;
  const state = useCouponsWorkspace({ api, english, notify });
  const { copy, coupons, loading, loadError, form, errors, editing } = state;
  const dir = english ? 'ltr' : 'rtl';
  const filter = FILTERS.includes(audience) ? audience : 'all';
  const [toggling, setToggling] = useState(() => new Set());
  const titleRef = useRef(null);

  function chooseFilter(key) {
    state.cancelDelete();
    onAudience(key === 'all' ? undefined : key);
  }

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

  // After a delete the card is gone; keep keyboard focus on the page, not on <body>.
  async function confirmDelete() {
    if (!(await state.confirmDelete())) return;
    const active = document.activeElement;
    if (!active || active === document.body) titleRef.current?.focus();
  }

  const matching = (key) => (key === 'all' ? coupons : coupons?.filter((coupon) => coupon.audience === key));
  const shown = matching(filter);

  return (
    <div className={`${styles.page} staff-surface page-enter`} dir={dir}>
      <header className={styles.pageHeader}>
        <div className={styles.headerTitle}>
          <h1 ref={titleRef} tabIndex={-1} className={styles.pageTitle}>{copy.title}</h1>
          <p className={styles.pageSubtitle}>{copy.subtitle}</p>
        </div>
        <div className={styles.headerActions}>
          <Button icon={Plus} onClick={() => state.openForm()}>{copy.add}</Button>
        </div>
      </header>

      <div className={styles.filters} role="group" aria-label={copy.filterLabel}>
        {FILTERS.map((key) => (
          <button
            key={key}
            type="button"
            aria-pressed={filter === key}
            className={`${look.chip} ${styles.filter}`}
            onClick={() => chooseFilter(key)}
          >
            {copy.filters[key]}
            <span className={look.chipCount}>{matching(key)?.length ?? '—'}</span>
          </button>
        ))}
      </div>

      {loadError ? (
        <LoadFailure
          compact={Boolean(coupons)}
          title={copy.loadFailed}
          cause={apiErrorMessage(loadError, { lang: english ? 'en' : 'ar' })}
          onRetry={() => state.loadCoupons()}
          retrying={loading}
        />
      ) : null}

      {!coupons ? (loadError ? null : (
        <ul className={styles.grid} aria-busy="true">
          {[0, 1, 2].map((n) => <li key={n} className={`${styles.ticketSkeleton} skeleton`} />)}
        </ul>
      )) : coupons.length === 0 ? (
        <div className={styles.empty}>
          <EmptyState icon={TicketPercent} title={copy.emptyTitle} description={copy.emptyHint} actionLabel={copy.add} onAction={() => state.openForm()} />
        </div>
      ) : shown.length === 0 ? (
        <div className={styles.empty}>
          <EmptyState
            icon={filter === 'vip' ? Crown : Globe}
            title={copy.filterEmpty[filter]}
            description={copy.filterEmptyHint}
            actionLabel={copy.filterShowAll}
            onAction={() => chooseFilter('all')}
          />
        </div>
      ) : (
        // While a refresh runs the cards stay on screen; aria-busy tells assistive tech they may change.
        <ul className={styles.grid} aria-busy={loading || undefined}>
          {shown.map((coupon) => (
            <TicketCard
              key={coupon.id}
              coupon={coupon}
              copy={copy}
              ui={ui}
              confirming={state.pendingDelete?.id === coupon.id}
              deleting={state.deleting}
              toggling={toggling.has(coupon.id)}
              onEdit={() => state.openForm(coupon)}
              onToggle={() => toggle(coupon)}
              onAskDelete={() => state.setPendingDelete(coupon)}
              onCancelDelete={state.cancelDelete}
              onConfirmDelete={confirmDelete}
            />
          ))}
        </ul>
      )}

      <Modal
        isOpen={state.formOpen}
        dir={dir}
        onClose={state.closeForm}
        closeLabel={copy.close}
        title={editing ? copy.editTitle : copy.addTitle}
        footer={(
          <>
            <Button variant="ghost" disabled={state.saving} onClick={state.closeForm}>{copy.cancel}</Button>
            <Button type="submit" form="coupon-form" icon={editing ? Pencil : Plus} loading={state.saving}>
              {editing ? copy.save : copy.create}
            </Button>
          </>
        )}
      >
        <form id="coupon-form" ref={state.formRef} data-edited={state.edited} dir={dir} className={styles.form} onSubmit={state.save} noValidate>
          <fieldset className={styles.audienceSet} disabled={Boolean(editing)}>
            <legend className={styles.fieldLegend}>
              {copy.audienceLabel}
              {editing ? <span className={styles.locked}><Lock size={12} aria-hidden="true" />{copy.audienceLocked}</span> : null}
            </legend>
            <div className={styles.audienceCards}>
              {['public', 'vip'].map((audience) => (
                <label key={audience} className={`${styles.audienceCard} ${form.audience === audience ? styles.audienceCardOn : ''}`}>
                  <input
                    type="radio"
                    name="coupon-audience"
                    value={audience}
                    checked={form.audience === audience}
                    onChange={() => state.updateField('audience', audience)}
                  />
                  {audience === 'vip' ? <Crown size={20} aria-hidden="true" /> : <Globe size={20} aria-hidden="true" />}
                  <span className={styles.audienceText}>
                    <strong>{copy.filters[audience]}</strong>
                    <span>{copy.audienceHelp[audience]}</span>
                  </span>
                </label>
              ))}
            </div>
          </fieldset>

          {form.audience === 'vip' ? (
            <CouponCustomerPicker
              copy={copy}
              customers={state.customers}
              current={editing?.customers?.[0]}
              value={form.customerId}
              onChange={(value) => state.updateField('customerId', value)}
              error={errors.customerId}
              onRetry={state.loadCustomers}
              ui={ui}
            />
          ) : null}

          <div className={styles.formRow}>
            <InputField
              label={copy.nameLabel}
              placeholder={copy.namePlaceholder}
              value={form.name}
              onChange={(event) => state.updateField('name', event.target.value)}
              error={errors.name}
              required
            />
            <InputField
              label={copy.codeLabel}
              placeholder="EID2026"
              dir="ltr"
              value={form.code}
              onChange={(event) => state.updateField('code', normalizeCouponCode(event.target.value))}
              error={errors.code}
              hint={copy.codeHint}
              required
            />
          </div>

          <fieldset className={styles.discountSet}>
            <legend className={styles.fieldLegend}>{copy.typeLabel}</legend>
            <div className={styles.segment}>
              {['percentage', 'fixed'].map((type) => (
                <label key={type} className={`${styles.segmentOption} ${form.type === type ? styles.segmentOn : ''}`}>
                  <input
                    type="radio"
                    name="coupon-type"
                    value={type}
                    checked={form.type === type}
                    onChange={() => state.updateField('type', type)}
                  />
                  {copy.typeOptions[type]}
                </label>
              ))}
            </div>
            <InputField
              label={copy.valueLabel}
              type="number"
              min="0.01"
              step="0.01"
              max={form.type === 'percentage' ? '100' : undefined}
              value={form.value}
              onChange={(event) => state.updateField('value', event.target.value)}
              error={errors.value}
              hint={copy.valueHint[form.type]}
              required
            />
          </fieldset>

          <label className={styles.activeRow}>
            <input
              type="checkbox"
              checked={form.isActive}
              onChange={(event) => state.updateField('isActive', event.target.checked)}
            />
            {copy.activeLabel}
          </label>
          {state.formError ? <p role="alert" className={styles.formError}>{state.formError}</p> : null}
        </form>
      </Modal>
    </div>
  );
}
