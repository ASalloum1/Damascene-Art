// «عناويني», variant B (#250 prototype, round 2): postal-label cards that open in place.
// A closed card has no buttons: clicking it turns that same card into its edit form with
// save, cancel and delete. Delete asks first inside the card; a confirmed delete breaks
// the card apart (disintegrate.js) before it leaves the list. The add card opens the same
// way. Saving an edit is a marked stand-in until #253 adds the update route.
import { useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { MapPin, Pencil, Plus, RotateCcw, Trash2, X } from 'lucide-react';
import { Button } from '../../../components/Button.jsx';
import { Skeleton } from '../../../components/Skeleton.jsx';
import { useToast } from '../../../components/toastContext.js';
import { usePrototypeState } from '../../../prototype/prototypeParams.js';
import { useAccountLanguage } from '../format.js';
import { ADDRESSES_COPY } from './addressesCopy.js';
import { AddressFields } from './AddressFields.jsx';
import { disintegrate } from './disintegrate.js';
import { EMPTY_ADDRESS, useAddresses, validateAddress } from './useAddresses.js';
import '../accountSurface.css';
import styles from './AddressesB.module.css';

const NEW = 'new';

function toForm(address) {
  return {
    country: address?.country ?? '',
    city: address?.city ?? '',
    street: address?.street ?? '',
    zip_code: address?.zip_code ?? '',
  };
}

export default function AddressesB() {
  const { lang, theme, dir } = useAccountLanguage();
  const t = ADDRESSES_COPY[lang];
  const forced = usePrototypeState();
  const data = useAddresses();
  const { showToast } = useToast();
  const load = forced === 'loading' ? 'loading' : forced === 'error' ? 'error' : data.load;
  const items = forced === 'empty' ? [] : data.items;

  // The open card: null, NEW, or an address id.
  const [open, setOpen] = useState(null);
  const [form, setForm] = useState(EMPTY_ADDRESS);
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState(null);
  const [confirming, setConfirming] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [leaving, setLeaving] = useState(null);

  const openCardRef = useRef(null);
  const dustRef = useRef(null);
  const togglesRef = useRef(new Map());
  const addTileRef = useRef(null);
  const keepRef = useRef(null);
  const deleteRef = useRef(null);
  const returnFocusRef = useRef(null);

  useEffect(() => {
    if (open !== null) openCardRef.current?.querySelector('input')?.focus();
    else if (returnFocusRef.current !== null) {
      const target = returnFocusRef.current === NEW ? addTileRef.current : togglesRef.current.get(returnFocusRef.current);
      (target ?? addTileRef.current)?.focus();
      returnFocusRef.current = null;
    }
  }, [open]);

  useEffect(() => {
    if (confirming) keepRef.current?.focus();
  }, [confirming]);

  const openCard = (key, address) => {
    if (leaving !== null) return;
    setOpen(key);
    setForm(key === NEW ? EMPTY_ADDRESS : toForm(address));
    setErrors({});
    setMessage(null);
    setConfirming(false);
  };
  const closeCard = (focusKey = open) => {
    returnFocusRef.current = focusKey;
    setOpen(null);
    setErrors({});
    setConfirming(false);
  };
  const setField = (field, value) => {
    setForm((prev) => ({ ...prev, [field]: value }));
    setErrors((prev) => ({ ...prev, [field]: undefined }));
  };

  const submit = async (event) => {
    event.preventDefault();
    const found = validateAddress(form);
    setErrors(found);
    if (Object.keys(found).length > 0) {
      setMessage({ type: 'error', text: t.checkFields, where: 'card' });
      return;
    }
    if (open !== NEW) {
      // PROTOTYPE ONLY: no update route yet (#253), so the change stays in this tab.
      data.editLocally(open, Object.fromEntries(Object.entries(form).map(([key, value]) => [key, value.trim()])));
      closeCard();
      return;
    }
    setSaving(true);
    const result = await data.add(form);
    setSaving(false);
    if (result.ok) {
      closeCard();
      showToast({ message: t.added, type: 'success' });
    } else {
      setMessage({ type: 'error', text: t[result.code], where: 'card' });
    }
  };

  const cancelDelete = () => {
    setConfirming(false);
    requestAnimationFrame(() => deleteRef.current?.focus());
  };

  const confirmDelete = async () => {
    const id = open;
    setDeleting(true);
    const result = await data.remove(id);
    // Render the settled card before it is copied into fragments.
    flushSync(() => setDeleting(false));
    if (!result.ok) {
      setConfirming(false);
      setMessage({ type: 'error', text: t[result.code], where: 'card' });
      return;
    }
    setLeaving(id);
    await disintegrate(openCardRef.current, dustRef.current, { rtl: dir === 'rtl' });
    data.forget(id);
    setLeaving(null);
    closeCard(NEW);
    showToast({ message: t.deleted, type: 'success' });
  };

  const onCardKeyDown = (event) => {
    if (event.key !== 'Escape' || saving || deleting || leaving !== null) return;
    event.preventDefault();
    if (confirming) cancelDelete();
    else closeCard();
  };

  const renderOpenCard = (address) => {
    const isNew = address === null;
    const headingId = `addresses-b-open-${isNew ? NEW : address.id}`;
    return (
      <section
        ref={openCardRef}
        className={styles.cardOpen}
        aria-labelledby={headingId}
        onKeyDown={onCardKeyDown}
        aria-busy={leaving !== null || undefined}
      >
        <div className={styles.openHead}>
          <span className={styles.pin} aria-hidden="true">{isNew ? <Plus size={16} /> : <MapPin size={16} />}</span>
          <h2 id={headingId} className={styles.openTitle}>
            {isNew ? t.newAddress : t.editAddressOf(address.city)}
          </h2>
          <button type="button" className={styles.iconButton} onClick={() => closeCard()} aria-label={t.close} disabled={saving || deleting}>
            <X size={18} aria-hidden="true" />
          </button>
        </div>
        {isNew ? null : <p className={styles.prototypeNote}>{t.prototypeEdit}</p>}
        <form onSubmit={submit} noValidate className={styles.openForm}>
          <div className={styles.fields}>
            <AddressFields values={form} errors={errors} onChange={setField} disabled={saving || confirming} t={t} idPrefix="addresses-b" />
          </div>
          {message?.where === 'card' ? <p className={styles.error} role="alert">{message.text}</p> : null}
          {confirming ? (
            <div className={styles.confirm} role="group" aria-labelledby="addresses-b-confirm">
              <p id="addresses-b-confirm" className={styles.confirmText}>{t.confirmMessage(address.city)}</p>
              <div className={styles.confirmActions}>
                <Button variant="danger" className={styles.confirmDelete} icon={<Trash2 size={15} />} loading={deleting} onClick={confirmDelete}>
                  {t.confirmDelete}
                </Button>
                <Button ref={keepRef} variant="outline" className="account-outline" onClick={cancelDelete} disabled={deleting}>{t.keep}</Button>
              </div>
            </div>
          ) : (
            <div className={styles.openActions}>
              <Button type="submit" variant="primary" loading={saving}>
                {isNew ? t.save : t.saveEdit}
              </Button>
              <Button variant="ghost" onClick={() => closeCard()} disabled={saving}>{t.cancel}</Button>
              {isNew ? null : (
                <button ref={deleteRef} type="button" className={styles.deleteButton} onClick={() => setConfirming(true)} disabled={saving}>
                  <Trash2 size={15} aria-hidden="true" />
                  {t.delete}
                </button>
              )}
            </div>
          )}
        </form>
      </section>
    );
  };

  return (
    <div className={`account-surface ${styles.surface}`} lang={lang} dir={dir} data-auth-theme={theme}>
      <div className={styles.page}>
        <header className={styles.header}>
          <h1 className={styles.title}>{t.title}</h1>
          <p className={styles.intro}>
            {t.intro}
            {load === 'ready' && items.length > 0 ? <span className={`${styles.count} tabular`}>{t.count(items.length)}</span> : null}
          </p>
        </header>

        {load === 'loading' ? (
          <div className={styles.tiles} role="status" aria-label={t.loading}>
            <Skeleton variant="card" count={3} className={styles.tileSkeleton} />
          </div>
        ) : load === 'error' ? (
          <div className={styles.loadError} role="alert">
            <p>{t.loadError}</p>
            <Button variant="outline" size="sm" className={styles.outlineButton} icon={<RotateCcw size={14} />} onClick={data.reload}>
              {t.retry}
            </Button>
          </div>
        ) : (
          <>
            {items.length === 0 ? (
              <div className={styles.empty}>
                <p className={styles.emptyTitle}>{t.emptyTitle}</p>
                <p className={styles.muted}>{t.emptyText}</p>
              </div>
            ) : null}
            <ul className={styles.tiles}>
              {open === NEW ? (
                <li className={styles.wide}>{renderOpenCard(null)}</li>
              ) : (
                <li>
                  <button ref={addTileRef} type="button" className={styles.addTile} onClick={() => openCard(NEW)}>
                    <span className={styles.addIcon} aria-hidden="true"><Plus size={22} /></span>
                    <span className={styles.addLabel}>{t.add}</span>
                    <span className={styles.muted}>{t.addHint}</span>
                  </button>
                </li>
              )}
              {items.map((address) => {
                if (open === address.id) {
                  return <li key={address.id} className={styles.wide}>{renderOpenCard(address)}</li>;
                }
                const edited = data.editedIds.has(address.id);
                return (
                  <li key={address.id}>
                    <article className={styles.tile} aria-labelledby={`addresses-b-${address.id}`}>
                      <div className={styles.tileTop}>
                        <span className={styles.pin} aria-hidden="true"><MapPin size={16} /></span>
                        {edited ? <span className={styles.editedTag}>{t.editedLocally}</span> : null}
                        <Pencil size={15} className={styles.editHint} aria-hidden="true" />
                      </div>
                      <h2 id={`addresses-b-${address.id}`} className={styles.city}>
                        <button
                          type="button"
                          ref={(node) => {
                            if (node) togglesRef.current.set(address.id, node);
                            else togglesRef.current.delete(address.id);
                          }}
                          className={styles.tileToggle}
                          onClick={() => openCard(address.id, address)}
                          aria-label={t.editLabel(address.city)}
                        >
                          {address.city}
                        </button>
                      </h2>
                      <p className={styles.street}>{address.street}</p>
                      <p className={styles.line}>
                        <span>{address.country}</span>
                        <span className={styles.zip}>
                          <span className={styles.zipLabel}>{t.zip}</span>
                          <bdi dir="ltr" className="tabular">{address.zip_code}</bdi>
                        </span>
                      </p>
                    </article>
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </div>
      <div ref={dustRef} className={styles.dust} aria-hidden="true" />
    </div>
  );
}
