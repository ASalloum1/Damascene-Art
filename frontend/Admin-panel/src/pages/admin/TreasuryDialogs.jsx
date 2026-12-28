// The management treasury's own operations: spending, a direct deposit and funding a store (#115). The Treasury
// Management page and the Admin home both open them, as the approved prototype does
// (prototype/treasury-withdrawal @ a4e996fd: MgmtDisburseForm, MgmtFundSiteForm, MgmtDepositForm).
import { useRef, useState } from 'react';
import {
  ApiError,
  createManagementDeposit,
  createManagementSpending,
  createStoreTreasuryFunding,
  describeApiError,
  fetchManagementTreasury,
} from '../../api/adminApi.js';
import Button from '../../components/ui/Button.jsx';
import Modal from '../../components/ui/Modal.jsx';
import { isolateText } from '../../../../shared/textDirection.js';
import { isolateMoney, nameAndMoney } from '../../../../shared/inlineValue.jsx';
import { isMoneyAmount, moneyAmountMessage } from '../../../../shared/moneyAmount.mjs';
import { useUnsavedChanges } from '../../../../shared/unsavedChanges.js';
import { storeDisplayName } from '../../../../shared/storeDisplayName.mjs';
import { SPENDING_CATEGORIES, TREASURY_COPY, operationCopy } from './treasuryCopy.js';
import { cents, decimal, money, newIdempotencyKey } from './treasuryMoney.js';
import styles from './TreasuryManagement.module.css';

// The largest amount the treasury requests accept.
const LARGEST_AMOUNT = 999999999999.99;

function modalLocale(english) {
  return { lang: english ? 'en' : 'ar', dir: english ? 'ltr' : 'rtl', closeLabel: english ? 'Close' : 'إغلاق' };
}

/**
 * Records management treasury spending, a direct deposit, or store funding. Open it with a
 * request `{ type, site }`. The balances it shows and sends as expected are the latest the page has:
 * opened while the page is still reloading (for example right after a deposit), it takes the
 * reloaded balances when they land instead of keeping the ones from before (#243, #165 review).
 */
export function ManagementOperationDialog({ request, sites, managementBalance, english, theme, onClose, onPosted, onDataRefreshed }) {
  const copy = TREASURY_COPY[english ? 'en' : 'ar'];
  const [operation, setOperation] = useState(() => (request ? {
    type: request.type,
    site: request.site ?? null,
    managementBalance: managementBalance ?? '0.00',
    siteBalance: request.site?.balance ?? null,
  } : null));
  const [draft, setDraft] = useState({ amount: '', category: '', note: '' });
  const [state, setState] = useState({ loading: false, error: '' });
  const key = useRef(newIdempotencyKey());
  // Adjusting state while rendering when a prop changes (https://react.dev/learn/you-might-not-need-an-effect#adjusting-some-state-when-a-prop-changes).
  const [seen, setSeen] = useState({ managementBalance, sites });
  if (seen.managementBalance !== managementBalance || seen.sites !== sites) {
    setSeen({ managementBalance, sites });
    setOperation((current) => {
      if (!current) return current;
      const site = current.site ? sites.find((candidate) => candidate.store.id === current.site.store.id) ?? current.site : null;
      return { ...current, site, managementBalance: managementBalance ?? '0.00', siteBalance: site ? site.balance ?? current.siteBalance : current.siteBalance };
    });
  }

  const text = operation ? operationCopy(copy, operation.type) : null;
  const amountCents = cents(draft.amount);
  const noteRequired = operation?.type === 'deposit' || (operation?.type === 'spending' && draft.category === 'other');
  const managementCents = cents(operation?.managementBalance);
  const amountInvalid = draft.amount !== '' && !isMoneyAmount(draft.amount, { max: LARGEST_AMOUNT });
  const exceedsBalance = !amountInvalid && ['spending', 'funding'].includes(operation?.type) && amountCents > managementCents;
  const invalid = !operation
    || amountInvalid
    || amountCents <= 0
    || (operation.type === 'funding' && !operation.site)
    || (operation.type === 'spending' && !draft.category)
    || (noteRequired && !draft.note.trim())
    || exceedsBalance;
  const edited = draft.amount !== '' || draft.category !== '' || draft.note.trim() !== '';
  // Only funding names a store.
  const told = (write, amount) => operation.site ? nameAndMoney(storeDisplayName(operation.site.store, english), (name) => write(amount, name)) : isolateMoney(write(amount));
  const { requestClose } = useUnsavedChanges(edited, onClose);

  const selectFundingSite = (siteId) => {
    const site = sites.find((candidate) => String(candidate.store.id) === siteId) || null;
    setOperation((current) => ({ ...current, site, siteBalance: site?.balance ?? null }));
    setDraft((current) => ({ ...current, amount: '', note: '' }));
    key.current = newIdempotencyKey();
  };

  const submit = async (event) => {
    event.preventDefault();
    if (invalid || state.loading) return;
    setState({ loading: true, error: '' });
    const amount = decimal(amountCents);
    const cleanNote = draft.note.trim();
    try {
      if (operation.type === 'spending') {
        await createManagementSpending({
          amount,
          category: draft.category,
          expected_balance: operation.managementBalance,
          idempotency_key: key.current,
          ...(cleanNote ? { note: cleanNote } : {}),
        });
      } else if (operation.type === 'deposit') {
        await createManagementDeposit({
          amount,
          expected_balance: operation.managementBalance,
          note: cleanNote,
          idempotency_key: key.current,
        });
      } else {
        await createStoreTreasuryFunding({
          store_id: operation.site.store.id,
          amount,
          management_expected_balance: operation.managementBalance,
          store_expected_balance: operation.siteBalance,
          idempotency_key: key.current,
          ...(cleanNote ? { note: cleanNote } : {}),
        });
      }
      setState({ loading: false, error: '' });
      onPosted(told(text.success, money(amount)));
    } catch (error) {
      console.error('ManagementOperationDialog.submit: failed to record management treasury movement', { type: operation.type, status: error?.status, message: error?.message });
      let message = describeApiError(error, copy.operationError);
      if (error instanceof ApiError && error.status === 409) {
        message = copy.operationStale;
        key.current = newIdempotencyKey();
        try {
          const refreshed = await fetchManagementTreasury();
          onDataRefreshed(refreshed);
          setOperation((current) => ({
            ...current,
            managementBalance: refreshed.management.balance,
            siteBalance: current.site ? refreshed.sites.find((site) => site.store.id === current.site.store.id)?.balance ?? current.siteBalance : current.siteBalance,
          }));
        } catch (refreshError) {
          console.error('ManagementOperationDialog.submit: failed to refresh after conflict', { status: refreshError?.status, message: refreshError?.message });
        }
      }
      setState({ loading: false, error: message });
    }
  };

  return (
    <Modal
      isOpen={Boolean(operation)}
      onClose={state.loading ? undefined : requestClose}
      title={text ? (operation.type === 'funding' && operation.site ? <>{text.title}: <bdi>{storeDisplayName(operation.site.store, english)}</bdi></> : text.title) : ''}
      theme={theme}
      {...modalLocale(english)}
      size="md"
      closeOnBackdrop={!state.loading}
      footer={(
        <>
          <Button variant="ghost" onClick={requestClose} disabled={state.loading}>{copy.cancelOperation}</Button>
          <Button type="submit" form="management-treasury-operation-form" loading={state.loading} disabled={invalid}>{invalid ? text?.confirm : told(text.confirmOf, money(amountCents / 100))}</Button>
        </>
      )}
    >
      {operation ? <form id="management-treasury-operation-form" data-edited={edited} className={styles.operationForm} onSubmit={submit} noValidate>
        <p className={styles.currentBalance}><span>{copy.managementBalance}</span><strong><bdi dir="ltr">{money(operation.managementBalance)}</bdi></strong></p>
        {operation.type === 'funding' ? <>
          <label className={styles.field}>
            <span>{copy.store}</span>
            <select aria-label={copy.store} value={operation.site?.store.id ?? ''} onChange={(event) => selectFundingSite(event.target.value)}>
              <option value="">{copy.chooseStore}</option>
              {sites.map((site) => <option key={site.store.id} value={site.store.id}>{storeDisplayName(site.store, english)} ({isolateText(money(site.balance))})</option>)}
            </select>
          </label>
          {operation.site ? <p className={styles.currentBalance}><span>{copy.balance}: <bdi>{storeDisplayName(operation.site.store, english)}</bdi></span><strong><bdi dir="ltr">{money(operation.siteBalance)}</bdi></strong></p> : null}
        </> : null}

        {operation.type === 'spending' ? <label className={styles.field}>
          <span>{copy.category}</span>
          <select aria-label={copy.category} value={draft.category} onChange={(event) => setDraft((current) => ({ ...current, category: event.target.value }))}>
            <option value="" disabled>{copy.chooseCategory}</option>
            {SPENDING_CATEGORIES.map((category) => <option key={category} value={category}>{copy.categories[category]}</option>)}
          </select>
        </label> : null}

        <label className={styles.field}>
          <span>{copy.operationAmount}</span>
          <input aria-label={copy.operationAmount} lang="en" dir="ltr" type="number" min="0.01" max={LARGEST_AMOUNT} step="0.01" inputMode="decimal" aria-invalid={amountInvalid || exceedsBalance || undefined} aria-describedby={amountInvalid || exceedsBalance ? 'treasury-operation-amount-error' : undefined} value={draft.amount} onChange={(event) => setDraft((current) => ({ ...current, amount: event.target.value }))} />
        </label>

        <label className={styles.field}>
          <span>{text.note}</span>
          <textarea
            className="growing-note"
            dir="auto"
            placeholder=" "
            aria-label={text.note}
            maxLength={500}
            rows={1}
            required={noteRequired}
            aria-describedby={noteRequired && !draft.note.trim() ? 'treasury-operation-note-hint' : undefined}
            value={draft.note}
            onChange={(event) => setDraft((current) => ({ ...current, note: event.target.value }))}
          />
        </label>

        <dl className={styles.preview}>
          <div><dt>{copy.operationAmount}</dt><dd>{money(amountCents / 100)}</dd></div>
          {operation.type !== 'deposit' ? <div><dt>{copy.managementAfterOperation}</dt><dd><bdi dir="ltr">{money((managementCents - amountCents) / 100)}</bdi></dd></div> : null}
        </dl>
        {amountInvalid ? <p id="treasury-operation-amount-error" className={styles.validation} role="alert">{isolateMoney(moneyAmountMessage(english, amountCents > LARGEST_AMOUNT * 100 ? { max: LARGEST_AMOUNT } : undefined))}</p> : null}
        {exceedsBalance ? <p id="treasury-operation-amount-error" className={styles.validation} role="alert">{copy.operationOverBalance}</p> : null}
        {noteRequired && !draft.note.trim() ? <p id="treasury-operation-note-hint" className={styles.noteHint} role="note">{text.noteRequired}</p> : null}
        {state.error ? <p className={styles.validation} role="alert">{state.error}</p> : null}
      </form> : null}
    </Modal>
  );
}
