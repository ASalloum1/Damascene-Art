// «عناويني», variant B (#250 prototype): label tiles with a side editor. Each address
// is a postal-label tile; the first tile adds one. Adding or editing opens an editor
// panel beside the tiles on desktop and under the heading on a phone, never a modal.
import { useEffect, useRef, useState } from 'react';
import { MapPin, Pencil, Plus, RotateCcw, Trash2, X } from 'lucide-react';
import { Button } from '../../../components/Button.jsx';
import ConfirmModal from '../../../components/ConfirmModal.jsx';
import { Skeleton } from '../../../components/Skeleton.jsx';
import { usePrototypeState } from '../../../prototype/prototypeParams.js';
import { useAccountLanguage } from '../format.js';
import { ADDRESSES_COPY } from './addressesCopy.js';
import { AddressFields } from './AddressFields.jsx';
import { EMPTY_ADDRESS, useAddresses, validateAddress } from './useAddresses.js';
import '../accountSurface.css';
import styles from './AddressesB.module.css';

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
  const load = forced === 'loading' ? 'loading' : forced === 'error' ? 'error' : data.load;
  const items = forced === 'empty' ? [] : data.items;

  // null, { mode: 'add' } or { mode: 'edit', id }
  const [editor, setEditor] = useState(null);
  const [form, setForm] = useState(EMPTY_ADDRESS);
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState(null);
  const [pendingDelete, setPendingDelete] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const editorRef = useRef(null);
  const editorKey = editor ? `${editor.mode}:${editor.id ?? ''}` : '';

  useEffect(() => {
    if (editorKey) editorRef.current?.querySelector('input')?.focus();
  }, [editorKey]);

  const openAdd = () => {
    setEditor({ mode: 'add' });
    setForm(EMPTY_ADDRESS);
    setErrors({});
    setMessage(null);
  };
  const openEdit = (address) => {
    setEditor({ mode: 'edit', id: address.id });
    setForm(toForm(address));
    setErrors({});
    setMessage(null);
  };
  const closeEditor = () => {
    setEditor(null);
    setErrors({});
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
      setMessage({ type: 'error', text: t.checkFields, where: 'editor' });
      return;
    }
    if (editor.mode === 'edit') {
      data.editLocally(editor.id, Object.fromEntries(Object.entries(form).map(([key, value]) => [key, value.trim()])));
      setEditor(null);
      return;
    }
    setSaving(true);
    const result = await data.add(form);
    setSaving(false);
    if (result.ok) {
      setEditor(null);
      setMessage({ type: 'success', text: t.added, where: 'list' });
    } else {
      setMessage({ type: 'error', text: t[result.code], where: 'editor' });
    }
  };

  const confirmDelete = async () => {
    if (!pendingDelete) return;
    setDeleting(true);
    const result = await data.remove(pendingDelete.id);
    setDeleting(false);
    if (result.ok) {
      if (editor?.id === pendingDelete.id) setEditor(null);
      setPendingDelete(null);
      setMessage(null);
    } else {
      setPendingDelete(null);
      setMessage({ type: 'error', text: t[result.code], where: 'list' });
    }
  };

  const editorOpen = Boolean(editor) && load === 'ready';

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

        {message?.where === 'list' ? (
          <p className={message.type === 'error' ? styles.error : styles.success} role={message.type === 'error' ? 'alert' : 'status'}>
            {message.text}
          </p>
        ) : null}

        <div className={editorOpen ? styles.layoutOpen : styles.layout}>
          {editorOpen ? (
            <section ref={editorRef} className={styles.editor} aria-labelledby="addresses-b-editor">
              <div className={styles.editorHead}>
                <h2 id="addresses-b-editor" className={styles.editorTitle}>
                  {editor.mode === 'edit' ? t.editAddress : t.newAddress}
                </h2>
                <button type="button" className={styles.iconButton} onClick={closeEditor} aria-label={t.close}>
                  <X size={18} aria-hidden="true" />
                </button>
              </div>
              {editor.mode === 'edit' ? <p className={styles.prototypeNote}>{t.prototypeEdit}</p> : null}
              <form onSubmit={submit} noValidate className={styles.editorForm}>
                <AddressFields values={form} errors={errors} onChange={setField} disabled={saving} t={t} idPrefix="addresses-b" />
                {message?.where === 'editor' ? <p className={styles.error} role="alert">{message.text}</p> : null}
                <div className={styles.editorActions}>
                  <Button type="submit" variant="primary" loading={saving}>
                    {editor.mode === 'edit' ? t.saveEdit : t.save}
                  </Button>
                  <Button variant="ghost" onClick={closeEditor} disabled={saving}>{t.cancel}</Button>
                </div>
              </form>
            </section>
          ) : null}

          <div className={styles.tilesArea}>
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
                  <li>
                    <button
                      type="button"
                      className={editor?.mode === 'add' ? `${styles.addTile} ${styles.addTileActive}` : styles.addTile}
                      onClick={openAdd}
                      aria-expanded={editor?.mode === 'add'}
                    >
                      <span className={styles.addIcon} aria-hidden="true"><Plus size={22} /></span>
                      <span className={styles.addLabel}>{t.add}</span>
                      <span className={styles.muted}>{t.addHint}</span>
                    </button>
                  </li>
                  {items.map((address) => {
                    const edited = data.editedIds.has(address.id);
                    const active = editor?.mode === 'edit' && editor.id === address.id;
                    return (
                      <li key={address.id}>
                        <article className={active ? `${styles.tile} ${styles.tileActive}` : styles.tile} aria-labelledby={`addresses-b-${address.id}`}>
                          <div className={styles.tileTop}>
                            <span className={styles.pin} aria-hidden="true"><MapPin size={16} /></span>
                            {edited ? <span className={styles.editedTag}>{t.editedLocally}</span> : null}
                          </div>
                          <h2 id={`addresses-b-${address.id}`} className={styles.city}>{address.city}</h2>
                          <p className={styles.street}>{address.street}</p>
                          <p className={styles.line}>
                            <span>{address.country}</span>
                            <span className={styles.zip}>
                              <span className={styles.zipLabel}>{t.zip}</span>
                              <bdi dir="ltr" className="tabular">{address.zip_code}</bdi>
                            </span>
                          </p>
                          <div className={styles.tileActions}>
                            <button type="button" className={styles.tileAction} onClick={() => openEdit(address)} aria-label={t.editLabel(address.city)}>
                              <Pencil size={15} aria-hidden="true" />
                              {t.edit}
                            </button>
                            <button
                              type="button"
                              className={`${styles.tileAction} ${styles.tileDelete}`}
                              onClick={() => setPendingDelete(address)}
                              aria-label={t.deleteLabel(address.city)}
                            >
                              <Trash2 size={15} aria-hidden="true" />
                              {t.delete}
                            </button>
                          </div>
                        </article>
                      </li>
                    );
                  })}
                </ul>
              </>
            )}
          </div>
        </div>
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
