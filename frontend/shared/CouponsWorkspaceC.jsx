// PROTOTYPE (#96): coupons variant C, "list and editor". Coupons grouped by
// audience in a list; the chosen coupon opens in an editor beside it (on a
// phone, in place of the list). Delete asks through the kit's ConfirmModal.
import { useEffect, useRef } from 'react';
import { ArrowLeft, ArrowRight, Crown, Globe, Lock, Pencil, Plus, RefreshCw, TicketPercent, Trash2 } from 'lucide-react';
import { formatCouponValue, normalizeCouponCode } from './coupons.mjs';
import useCouponsWorkspace from './useCouponsWorkspace.js';
import CouponCustomerPicker from './CouponCustomerPicker.jsx';
import styles from './CouponsWorkspaceC.module.css';

const SECTIONS = ['public', 'vip'];

function CouponRow({ coupon, copy, selected, onSelect }) {
  const vip = coupon.audience === 'vip';
  return (
    <li>
      <button
        type="button"
        className={`${styles.row} ${selected ? styles.rowOn : ''}`}
        aria-current={selected ? 'true' : undefined}
        onClick={onSelect}
      >
        <span className={styles.rowMain}>
          <bdi className={styles.rowCode}>{coupon.code}</bdi>
          <span className={styles.rowName}>
            {coupon.name}
            {vip ? <> · <span className={styles.rowCustomer}>{coupon.customers?.[0]?.name}</span></> : null}
          </span>
        </span>
        <span className={styles.rowEnd}>
          <bdi className={styles.rowValue}>{formatCouponValue(coupon)}</bdi>
          <span className={`${styles.rowStatus} ${coupon.is_active ? styles.rowStatusOn : ''}`}>
            <span className={styles.dot} aria-hidden="true" />
            {coupon.is_active ? copy.active : copy.inactive}
          </span>
        </span>
      </button>
    </li>
  );
}

export default function CouponsWorkspaceC({ api, ui, english, notify }) {
  const { Button, ConfirmModal, InputField, SelectField, EmptyState } = ui;
  const state = useCouponsWorkspace({ api, english, notify });
  const { copy, coupons, loading, form, errors, editing, formOpen } = state;
  const dir = english ? 'ltr' : 'rtl';
  const editorHeading = useRef(null);
  const BackIcon = english ? ArrowLeft : ArrowRight;

  useEffect(() => {
    if (formOpen) editorHeading.current?.focus();
  }, [formOpen, editing]);

  const grouped = { public: [], vip: [] };
  for (const coupon of coupons) grouped[coupon.audience]?.push(coupon);

  return (
    <div className={`${styles.page} page-enter`} dir={dir}>
      <header className={styles.pageHeader}>
        <div className={styles.headerTitle}>
          <h1 className={styles.pageTitle}>{copy.title}</h1>
          <p className={styles.pageSubtitle}>{copy.subtitle}</p>
        </div>
        <div className={styles.headerActions}>
          <Button icon={RefreshCw} variant="outline" onClick={() => state.loadCoupons()} disabled={loading}>{copy.refresh}</Button>
          <Button icon={Plus} onClick={() => state.openForm()}>{copy.add}</Button>
        </div>
      </header>

      {state.loadFailed ? (
        <p className={styles.loadError} role="alert">
          {copy.loadFailed}
          <Button variant="ghost" size="sm" onClick={() => state.loadCoupons()}>{copy.retry}</Button>
        </p>
      ) : null}

      <div className={`${styles.workbench} ${formOpen ? styles.workbenchEditing : ''}`}>
        <nav className={styles.listPanel} aria-label={copy.title}>
          {loading && coupons.length === 0 ? (
            <div className={styles.listSkeleton} aria-busy="true">
              {[0, 1, 2, 3].map((n) => <span key={n} className="skeleton" />)}
            </div>
          ) : coupons.length === 0 && !state.loadFailed ? (
            <EmptyState icon={TicketPercent} title={copy.emptyTitle} description={copy.emptyHint} />
          ) : (
            SECTIONS.map((audience) => (
              <section key={audience} className={styles.section} aria-labelledby={`coupon-section-${audience}`}>
                <h2 id={`coupon-section-${audience}`} className={styles.sectionTitle}>
                  {audience === 'vip' ? <Crown size={15} aria-hidden="true" /> : <Globe size={15} aria-hidden="true" />}
                  {copy.sections[audience]}
                  <span className={styles.sectionCount}>{grouped[audience].length}</span>
                </h2>
                {grouped[audience].length === 0 ? (
                  <p className={styles.sectionEmpty}>{copy.sectionEmpty}</p>
                ) : (
                  <ul className={styles.rows}>
                    {grouped[audience].map((coupon) => (
                      <CouponRow
                        key={coupon.id}
                        coupon={coupon}
                        copy={copy}
                        selected={formOpen && editing?.id === coupon.id}
                        onSelect={() => state.openForm(coupon)}
                      />
                    ))}
                  </ul>
                )}
              </section>
            ))
          )}
        </nav>

        <section className={styles.editor} aria-labelledby="coupon-editor-title">
          {formOpen ? (
            <form id="coupon-form-c" dir={dir} className={styles.form} onSubmit={state.save} noValidate>
              <div className={styles.editorHead}>
                <button type="button" className={styles.back} onClick={state.closeForm} disabled={state.saving}>
                  <BackIcon size={16} aria-hidden="true" />
                  {copy.backToList}
                </button>
                <h2 id="coupon-editor-title" ref={editorHeading} tabIndex={-1} className={styles.editorTitle}>
                  {editing ? copy.editTitle : copy.addTitle}
                  {editing ? <bdi className={styles.editorCode}>{editing.code}</bdi> : null}
                </h2>
              </div>

              <div className={styles.editorBody}>
                <fieldset className={styles.audienceSet} disabled={Boolean(editing)}>
                  <legend className={styles.fieldLegend}>{copy.audienceLabel}</legend>
                  <div className={styles.segment}>
                    {['public', 'vip'].map((audience) => (
                      <label key={audience} className={`${styles.segmentOption} ${form.audience === audience ? styles.segmentOn : ''}`}>
                        <input
                          type="radio"
                          name="coupon-audience-c"
                          value={audience}
                          checked={form.audience === audience}
                          onChange={() => state.updateField('audience', audience)}
                        />
                        {audience === 'vip' ? <Crown size={15} aria-hidden="true" /> : <Globe size={15} aria-hidden="true" />}
                        {copy.audienceOptions[audience]}
                      </label>
                    ))}
                  </div>
                  {editing ? (
                    <p className={styles.fieldNote}><Lock size={12} aria-hidden="true" />{copy.audienceLocked}</p>
                  ) : (
                    <p className={styles.fieldNote}>{copy.audienceHelp[form.audience]}</p>
                  )}
                </fieldset>

                {form.audience === 'vip' ? (
                  <CouponCustomerPicker
                    key={editing?.id ?? 'new'}
                    copy={copy}
                    customers={state.customers}
                    current={editing?.customers?.[0]}
                    value={form.customerId}
                    onChange={(value) => state.updateField('customerId', value)}
                    error={errors.customerId}
                    onRetry={state.loadCustomers}
                    ui={ui}
                    mode="card"
                  />
                ) : null}

                <div className={styles.formGrid}>
                  <div className={styles.full}>
                    <InputField
                      label={copy.nameLabel}
                      placeholder={copy.namePlaceholder}
                      value={form.name}
                      onChange={(event) => state.updateField('name', event.target.value)}
                      error={errors.name}
                      required
                    />
                  </div>
                  <div className={styles.full}>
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
                  <SelectField
                    label={copy.typeLabel}
                    value={form.type}
                    onChange={(event) => state.updateField('type', event.target.value)}
                    options={[
                      { value: 'percentage', label: copy.typeOptions.percentage },
                      { value: 'fixed', label: copy.typeOptions.fixed },
                    ]}
                    required
                  />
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
                </div>

                <label className={styles.activeRow}>
                  <input
                    type="checkbox"
                    checked={form.isActive}
                    onChange={(event) => state.updateField('isActive', event.target.checked)}
                  />
                  {copy.activeLabel}
                </label>
                {state.formError ? <p role="alert" className={styles.formError}>{state.formError}</p> : null}
              </div>

              <div className={styles.editorFoot}>
                {editing ? (
                  <Button variant="ghost" icon={Trash2} className={styles.deleteBtn} disabled={state.saving} onClick={() => state.setPendingDelete(editing)}>
                    {copy.delete}
                  </Button>
                ) : <span />}
                <div className={styles.footActions}>
                  <Button variant="ghost" disabled={state.saving} onClick={state.closeForm}>{copy.cancel}</Button>
                  <Button type="submit" icon={editing ? Pencil : Plus} loading={state.saving}>
                    {editing ? copy.save : copy.create}
                  </Button>
                </div>
              </div>
            </form>
          ) : (
            <div className={styles.placeholder}>
              <TicketPercent size={36} aria-hidden="true" />
              <h2 id="coupon-editor-title" className={styles.placeholderTitle}>{copy.editorEmptyTitle}</h2>
              <p className={styles.placeholderHint}>{copy.editorEmptyHint}</p>
              <Button icon={Plus} variant="outline" onClick={() => state.openForm()}>{copy.add}</Button>
            </div>
          )}
        </section>
      </div>

      <ConfirmModal
        isOpen={Boolean(state.pendingDelete)}
        onClose={state.cancelDelete}
        onConfirm={state.confirmDelete}
        title={copy.deleteTitle}
        message={state.pendingDelete ? copy.deleteMessage(state.pendingDelete.code) : ''}
        confirmLabel={copy.delete}
        cancelLabel={copy.cancel}
        loading={state.deleting}
      />
    </div>
  );
}
