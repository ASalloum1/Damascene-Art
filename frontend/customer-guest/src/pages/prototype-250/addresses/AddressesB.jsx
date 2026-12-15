// #250 B: edit the selected postal label in place. Only a successful delete starts the exit.
import { useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { MapPin, Pencil, Plus, RotateCcw, Trash2, X } from 'lucide-react';
import { Button } from '../../../components/Button.jsx';
import Modal from '../../../components/Modal.jsx';
import { Skeleton } from '../../../components/Skeleton.jsx';
import { useToast } from '../../../components/toastContext.js';
import { usePrototypeState } from '../../../prototype/prototypeParams.js';
import { useAccountLanguage } from '../format.js';
import { ADDRESSES_COPY } from './addressesCopy.js';
import { AddressFields } from './AddressFields.jsx';
import { useLabelExit } from './disintegrate.js';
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
  const listRef = useRef(null);
  const removeLabel = useLabelExit(listRef);
  const togglesRef = useRef(new Map());
  const addTileRef = useRef(null);
  const keepRef = useRef(null);
  const returnFocusRef = useRef(null);

  useEffect(() => {
    if (open !== null) openCardRef.current?.querySelector('input')?.focus();
    else if (returnFocusRef.current !== null) {
      const target = returnFocusRef.current === NEW ? addTileRef.current : togglesRef.current.get(returnFocusRef.current);
      (target ?? addTileRef.current)?.focus();
      returnFocusRef.current = null;
    }
  }, [open]);

  const addressToDelete = confirming ? items.find((item) => item.id === open) : null;

  const openCard = (key, address) => {
    if (saving || deleting || leaving !== null) return;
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
      openCardRef.current?.querySelector('[name="' + Object.keys(found)[0] + '"]')?.focus();
      setMessage({ type: 'error', text: t.checkFields, where: 'card' });
      return;
    }
    setSaving(true);
    const result = await data.save(form, open === NEW ? null : open);
    setSaving(false);
    if (result.ok) {
      closeCard();
      showToast({ message: open === NEW ? t.added : t.edited, type: 'success' });
    } else {
      setMessage({ type: 'error', text: t[result.code], where: 'card' });
    }
  };

  const cancelDelete = () => {
    setConfirming(false);
  };

  const confirmDelete = async () => {
    const id = open;
    setConfirming(false);
    setDeleting(true);
    const result = await data.remove(id);
    if (!result.ok) {
      setDeleting(false);
      setMessage({ type: 'error', text: t[result.code], where: 'card' });
      return;
    }
    setLeaving(id);
    removeLabel(openCardRef.current, () => {
      flushSync(() => {
        data.forget(id);
        setLeaving(null);
        setDeleting(false);
        closeCard(NEW);
      });
      showToast({ message: t.deleted, type: 'success' });
    });
  };

  const onCardKeyDown = (event) => {
    if (event.key !== 'Escape' || confirming || saving || deleting || leaving !== null) return;
    event.preventDefault();
    closeCard();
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
            {isNew ? t.newAddress : <>{t.editAddressOf} <bdi>{address.city}</bdi></>}
          </h2>
          <button type="button" className={styles.iconButton} onClick={() => closeCard()} aria-label={t.close} disabled={saving || deleting}>
            <X size={18} aria-hidden="true" />
          </button>
        </div>
        <form onSubmit={submit} noValidate className={styles.openForm}>
          <div className={styles.fields}>
            <AddressFields values={form} errors={errors} onChange={setField} disabled={saving || deleting} t={t} idPrefix="addresses-b" />
          </div>
          {message?.where === 'card' ? <p className={styles.error} role="alert">{message.text}</p> : null}
          <div className={isNew ? styles.openActions : styles.editActions}>
            {isNew ? null : (
              <button
                type="button"
                className={styles.deleteButton}
                aria-label={t.delete}
                disabled={saving}
                aria-disabled={deleting}
                onClick={(event) => {
                  if (deleting) return;
                  event.currentTarget.focus();
                  setConfirming(true);
                }}
              >
                <Trash2 size={20} aria-hidden="true" />
              </button>
            )}
            <Button type="submit" variant="primary" loading={saving} disabled={deleting}>
              {isNew ? t.save : t.saveEdit}
            </Button>
            {isNew ? <Button variant="ghost" onClick={() => closeCard()} disabled={saving}>{t.cancel}</Button> : null}
          </div>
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
            <ul ref={listRef} className={styles.tiles}>
              {open === NEW ? (
                <li className={styles.editing}>{renderOpenCard(null)}</li>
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
                  return <li key={address.id} className={styles.editing}>{renderOpenCard(address)}</li>;
                }
                return (
                  <li key={address.id}>
                    <article className={styles.tile} aria-labelledby={`addresses-b-${address.id}`}>
                      <div className={styles.tileTop}>
                        <span className={styles.pin} aria-hidden="true"><MapPin size={16} /></span>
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
                          <bdi>{address.city}</bdi>
                        </button>
                      </h2>
                      <p className={styles.street}><bdi>{address.street}</bdi></p>
                      <p className={styles.line}>
                        <bdi>{address.country}</bdi>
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
      <Modal
        isOpen={Boolean(addressToDelete)}
        onClose={cancelDelete}
        title={t.delete}
        closeLabel={t.close}
        size="sm"
        surfaceClassName={`account-surface ${styles.confirmSurface}`}
        theme={theme}
        initialFocusRef={keepRef}
        footer={
          <div className={styles.confirmActions}>
            <Button ref={keepRef} variant="outline" className="account-outline" onClick={cancelDelete}>{t.keep}</Button>
            <Button variant="danger" className={styles.confirmDelete} icon={<Trash2 size={15} aria-hidden="true" />} onClick={confirmDelete}>
              {t.confirmDelete}
            </Button>
          </div>
        }
      >
        <p className={styles.confirmText} dir="auto">
          {t.confirmMessage[0]}<bdi>{addressToDelete?.city}</bdi>{t.confirmMessage[1]}
        </p>
      </Modal>
    </div>
  );
}
