// «عناويني», variant C (#250 prototype): a compact list. One column; «إضافة عنوان»
// opens an inline form above the list, each address is one divided row with icon
// actions, and a row edits in place. With no address yet the form starts open.
import { useEffect, useRef, useState } from 'react';
import { MapPin, Pencil, Plus, RotateCcw, Trash2 } from 'lucide-react';
import { Button } from '../../../components/Button.jsx';
import ConfirmModal from '../../../components/ConfirmModal.jsx';
import { Skeleton } from '../../../components/Skeleton.jsx';
import { usePrototypeState } from '../../../prototype/prototypeParams.js';
import { useAccountLanguage } from '../format.js';
import { ADDRESSES_COPY } from './addressesCopy.js';
import { AddressFields } from './AddressFields.jsx';
import { EMPTY_ADDRESS, useAddresses, validateAddress } from './useAddresses.js';
import '../accountSurface.css';
import styles from './AddressesC.module.css';

function toForm(address) {
  return {
    country: address?.country ?? '',
    city: address?.city ?? '',
    street: address?.street ?? '',
    zip_code: address?.zip_code ?? '',
  };
}

const trimmed = (form) => Object.fromEntries(Object.entries(form).map(([key, value]) => [key, value.trim()]));

export default function AddressesC() {
  const { lang, theme, dir } = useAccountLanguage();
  const t = ADDRESSES_COPY[lang];
  const forced = usePrototypeState();
  const data = useAddresses();
  const load = forced === 'loading' ? 'loading' : forced === 'error' ? 'error' : data.load;
  const items = forced === 'empty' ? [] : data.items;

  // null until the customer opens or closes the form; an empty list opens it by default.
  const [addOpen, setAddOpen] = useState(null);
  const [addForm, setAddForm] = useState(EMPTY_ADDRESS);
  const [addErrors, setAddErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const [addMessage, setAddMessage] = useState('');
  const [editingId, setEditingId] = useState(null);
  const [editForm, setEditForm] = useState(EMPTY_ADDRESS);
  const [editErrors, setEditErrors] = useState({});
  const [pendingDelete, setPendingDelete] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [notice, setNotice] = useState(null);
  const addRef = useRef(null);

  const showAdd = load === 'ready' && (addOpen ?? items.length === 0);

  useEffect(() => {
    if (addOpen) addRef.current?.querySelector('input')?.focus();
  }, [addOpen]);

  const toggleAdd = () => {
    setAddOpen(!showAdd);
    setAddForm(EMPTY_ADDRESS);
    setAddErrors({});
    setAddMessage('');
  };

  const submitAdd = async (event) => {
    event.preventDefault();
    const found = validateAddress(addForm);
    setAddErrors(found);
    if (Object.keys(found).length > 0) {
      setAddMessage(t.checkFields);
      return;
    }
    setSaving(true);
    const result = await data.add(addForm);
    setSaving(false);
    if (result.ok) {
      setAddOpen(false);
      setAddForm(EMPTY_ADDRESS);
      setAddMessage('');
      setNotice({ type: 'success', text: t.added });
    } else {
      setAddMessage(t[result.code]);
    }
  };

  const startEdit = (address) => {
    setEditingId(address.id);
    setEditForm(toForm(address));
    setEditErrors({});
  };
  const submitEdit = (event) => {
    event.preventDefault();
    const found = validateAddress(editForm);
    setEditErrors(found);
    if (Object.keys(found).length > 0) return;
    data.editLocally(editingId, trimmed(editForm));
    setEditingId(null);
  };

  const confirmDelete = async () => {
    if (!pendingDelete) return;
    setDeleting(true);
    const result = await data.remove(pendingDelete.id);
    setDeleting(false);
    setPendingDelete(null);
    setNotice(result.ok ? null : { type: 'error', text: t[result.code] });
  };

  return (
    <div className={`account-surface ${styles.surface}`} lang={lang} dir={dir} data-auth-theme={theme}>
      <div className={styles.page}>
        <header className={styles.header}>
          <div>
            <h1 className={styles.title}>{t.title}</h1>
            <p className={styles.muted}>
              {load === 'ready' && items.length > 0 ? <span className="tabular">{t.count(items.length)}</span> : t.intro}
            </p>
          </div>
          {/* With no address the form is the page's purpose, so it has no toggle. */}
          {load === 'ready' && !(showAdd && items.length === 0) ? (
            <Button
              variant={showAdd ? 'ghost' : 'primary'}
              icon={showAdd ? undefined : <Plus size={16} />}
              onClick={toggleAdd}
              aria-expanded={showAdd}
              aria-controls="addresses-c-add"
            >
              {showAdd ? t.cancel : t.add}
            </Button>
          ) : null}
        </header>

        {notice ? (
          <p className={notice.type === 'error' ? styles.error : styles.success} role={notice.type === 'error' ? 'alert' : 'status'}>
            {notice.text}
          </p>
        ) : null}

        {showAdd ? (
          <section id="addresses-c-add" ref={addRef} className={styles.addPanel} aria-labelledby="addresses-c-add-title">
            <h2 id="addresses-c-add-title" className={styles.panelTitle}>{t.newAddress}</h2>
            <form onSubmit={submitAdd} noValidate>
              <div className={styles.formGrid}>
                <AddressFields values={addForm} errors={addErrors} onChange={(field, value) => {
                  setAddForm((prev) => ({ ...prev, [field]: value }));
                  setAddErrors((prev) => ({ ...prev, [field]: undefined }));
                }} disabled={saving} t={t} idPrefix="addresses-c-add" />
              </div>
              {addMessage ? <p className={styles.error} role="alert">{addMessage}</p> : null}
              <div className={styles.actions}>
                <Button type="submit" variant="primary" loading={saving}>{t.save}</Button>
              </div>
            </form>
          </section>
        ) : null}

        {load === 'loading' ? (
          <div className={styles.list} role="status" aria-label={t.loading}>
            {[0, 1, 2].map((key) => (
              <div key={key} className={styles.skeletonRow}>
                <Skeleton width={36} height={36} />
                <Skeleton width="60%" />
              </div>
            ))}
          </div>
        ) : load === 'error' ? (
          <div className={styles.loadError} role="alert">
            <p>{t.loadError}</p>
            <Button variant="outline" size="sm" className={styles.outlineButton} icon={<RotateCcw size={14} />} onClick={data.reload}>
              {t.retry}
            </Button>
          </div>
        ) : items.length === 0 ? (
          <div className={styles.empty}>
            <MapPin size={32} strokeWidth={1.4} aria-hidden="true" className={styles.emptyIcon} />
            <div>
              <p className={styles.emptyTitle}>{t.emptyTitle}</p>
              <p className={styles.muted}>{t.emptyText}</p>
            </div>
          </div>
        ) : (
          <ul className={styles.list}>
            {items.map((address) => (
              <li key={address.id} className={editingId === address.id ? styles.rowEditing : styles.row}>
                {editingId === address.id ? (
                  <form onSubmit={submitEdit} noValidate aria-label={t.editAddress}>
                    <p className={styles.prototypeNote}>{t.prototypeEdit}</p>
                    <div className={styles.formGrid}>
                      <AddressFields values={editForm} errors={editErrors} onChange={(field, value) => {
                        setEditForm((prev) => ({ ...prev, [field]: value }));
                        setEditErrors((prev) => ({ ...prev, [field]: undefined }));
                      }} disabled={false} t={t} idPrefix={`addresses-c-edit-${address.id}`} />
                    </div>
                    <div className={styles.actions}>
                      <Button type="submit" variant="primary" size="sm">{t.saveEdit}</Button>
                      <Button variant="ghost" size="sm" onClick={() => setEditingId(null)}>{t.cancel}</Button>
                    </div>
                  </form>
                ) : (
                  <>
                    <span className={styles.pin} aria-hidden="true"><MapPin size={18} /></span>
                    <p className={styles.summary}>
                      <strong className={styles.city}>{address.city}</strong>
                      <span className={styles.street}>{address.street}</span>
                      <span className={styles.meta}>
                        {address.country}
                        <span aria-hidden="true"> · </span>
                        <bdi dir="ltr" className="tabular">{address.zip_code}</bdi>
                      </span>
                      {data.editedIds.has(address.id) ? <span className={styles.editedTag}>{t.editedLocally}</span> : null}
                    </p>
                    <span className={styles.rowActions}>
                      <button type="button" className={styles.iconButton} onClick={() => startEdit(address)} aria-label={t.editLabel(address.city)} title={t.edit}>
                        <Pencil size={17} aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        className={`${styles.iconButton} ${styles.deleteButton}`}
                        onClick={() => setPendingDelete(address)}
                        aria-label={t.deleteLabel(address.city)}
                        title={t.delete}
                      >
                        <Trash2 size={17} aria-hidden="true" />
                      </button>
                    </span>
                  </>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>

      <ConfirmModal
        isOpen={pendingDelete !== null}
        onClose={() => { if (!deleting) setPendingDelete(null); }}
        onConfirm={confirmDelete}
        title={t.confirmTitle}
        message={pendingDelete ? t.confirmMessage(pendingDelete.city) : ''}
        confirmLabel={t.delete}
        cancelLabel={t.cancel}
        loading={deleting}
      />
    </div>
  );
}
