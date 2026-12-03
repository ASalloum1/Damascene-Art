import { useEffect, useId, useRef, useState } from 'react';
import { useAuthPreferences } from './authPreferencesContext.js';
import styles from './ProposalGalleryEditor.module.css';

const MAX_IMAGES = 5;
const MAX_FILE_BYTES = 5 * 1024 * 1024;
const ACCEPTED_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
function formatCount(value) {
  return String(value);
}
function makeKey() {
  return globalThis.crypto?.randomUUID?.() || `draft-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

function normalizeEntry(entry) {
  return {
    key: entry.product_image_id ? `image-${entry.product_image_id}` : entry.draft_image_id ? `draft-${entry.draft_image_id}` : makeKey(),
    product_image_id: entry.product_image_id ?? null,
    draft_image_id: entry.draft_image_id ?? null,
    image_url: entry.image_url ?? entry.image_path ?? '',
    source: entry.source ?? 'uploaded',
    is_primary: Boolean(entry.is_primary),
    removed: Boolean(entry.removed),
    status: entry.status ?? null,
    file: null,
  };
}

function buildSubmission(entries, baseFingerprint, baseRevision) {
  const files = entries.filter((entry) => entry.file).map((entry) => entry.file);
  const indexByKey = new Map(entries.filter((entry) => entry.file).map((entry, index) => [entry.key, index]));
  const manifestEntries = entries.map((entry) => {
    const value = {
      removed: entry.removed,
      is_primary: entry.is_primary,
    };
    if (entry.product_image_id) value.product_image_id = entry.product_image_id;
    else if (entry.draft_image_id) value.draft_image_id = entry.draft_image_id;
    else value.new_image_index = indexByKey.get(entry.key);
    return value;
  });

  return {
    manifest: { base_fingerprint: baseFingerprint ?? null, revision: baseRevision ?? 0, entries: manifestEntries },
    files,
  };
}

export default function ProposalGalleryEditor({
  baseFingerprint = null,
  baseRevision = 0,
  initialEntries = [],
  onChange,
  heading,
  description,
  required = false,
}) {
  const { preferences } = useAuthPreferences();
  const english = preferences.language === 'en';
  const headingId = useId();
  const [entries, setEntries] = useState(() => initialEntries.map(normalizeEntry));
  const [error, setError] = useState('');
  const [lightbox, setLightbox] = useState(null);
  const [draggedKey, setDraggedKey] = useState(null);
  const uploadRef = useRef(null);
  const dialogRef = useRef(null);
  const objectUrls = useRef(new Set());
  const synchronizedRevision = useRef(baseRevision);

  const text = english ? {
    heading: heading || 'Proposed product gallery',
    description: description || 'Add, arrange, and choose the primary image. Changes stay private until a reviewer approves them.',
    count: (count) => `${formatCount(count)} of ${formatCount(MAX_IMAGES)} active images`,
    upload: 'Add images',
    fileHint: 'JPEG, PNG, or WebP, up to 5 MB per image',
    empty: required ? 'Add at least one image to submit this new product.' : 'No gallery changes proposed.',
    primary: 'Primary',
    makePrimary: 'Make primary',
    added: 'Added',
    deleteRequested: 'Removal requested',
    restore: 'Restore image',
    remove: 'Request removal',
    previous: 'Move earlier',
    next: 'Move later',
    openPreview: (position) => `Preview image ${formatCount(position)}`,
    closePreview: 'Close image preview',
    typeError: 'Choose JPEG, PNG, or WebP images.',
    sizeError: 'Each image must be 5 MB or smaller.',
    countError: `Keep no more than ${MAX_IMAGES} active images. Remove one or more images before adding another.`,
    minimumError: 'Keep at least one active image in the proposed gallery.',
    uploadLabel: 'Choose gallery images',
  } : {
    heading: heading || 'معرض الصور المقترح',
    description: description || 'أضف الصور ورتّبها واختر الأساسية. تبقى التغييرات خاصة حتى يعتمدها المراجع.',
    count: (count) => `${formatCount(count)} من ${formatCount(MAX_IMAGES)} صور نشطة`,
    upload: 'إضافة صور',
    fileHint: 'JPEG أو PNG أو WebP، حتى 5 ميغابايت للصورة',
    empty: required ? 'أضف صورة واحدة على الأقل لإرسال الصنف الجديد.' : 'لا توجد تغييرات مقترحة على المعرض.',
    primary: 'أساسية',
    makePrimary: 'تعيين كرئيسية',
    added: 'مضافة',
    deleteRequested: 'مطلوب حذفها',
    restore: 'استعادة الصورة',
    remove: 'طلب حذف الصورة',
    previous: 'تقديم الصورة',
    next: 'تأخير الصورة',
    openPreview: (position) => `معاينة الصورة ${formatCount(position)}`,
    closePreview: 'إغلاق معاينة الصورة',
    typeError: 'اختر صورًا بصيغة JPEG أو PNG أو WebP.',
    sizeError: 'يجب ألا يتجاوز حجم الصورة 5 ميغابايت.',
    countError: `أبقِ خمس صور نشطة كحد أقصى. احذف صورة قبل إضافة أخرى.`,
    minimumError: 'أبقِ صورة واحدة نشطة على الأقل في المعرض المقترح.',
    uploadLabel: 'اختيار صور المعرض',
  };

  useEffect(() => () => {
    for (const url of objectUrls.current) URL.revokeObjectURL(url);
  }, []);

  useEffect(() => {
    if (baseRevision === synchronizedRevision.current) return;
    synchronizedRevision.current = baseRevision;

    const existingKeys = new Set(entries.map((entry) => entry.key));
    const additions = initialEntries
      .map(normalizeEntry)
      .filter((entry) => !existingKeys.has(entry.key));
    if (additions.length === 0) return;

    const nextEntries = [...entries, ...additions];
    setEntries(nextEntries);
    onChange?.(buildSubmission(nextEntries, baseFingerprint, baseRevision));
  }, [baseFingerprint, baseRevision, entries, initialEntries, onChange]);

  useEffect(() => {
    if (!lightbox || !dialogRef.current || dialogRef.current.open) return;
    dialogRef.current.showModal();
  }, [lightbox]);

  function emit(nextEntries) {
    setEntries(nextEntries);
    onChange?.(buildSubmission(nextEntries, baseFingerprint, baseRevision));
  }

  function addFiles(event) {
    const picked = Array.from(event.currentTarget.files || []);
    event.currentTarget.value = '';
    if (!picked.length) return;

    const activeCount = entries.filter((entry) => !entry.removed).length;
    let capacity = Math.max(0, MAX_IMAGES - activeCount);
    const nextEntries = [...entries];
    let nextError = '';
    for (const file of picked) {
      if (!ACCEPTED_TYPES.has(file.type)) {
        nextError = text.typeError;
        continue;
      }
      if (file.size > MAX_FILE_BYTES) {
        nextError = text.sizeError;
        continue;
      }
      if (capacity <= 0) {
        nextError = text.countError;
        continue;
      }
      const key = makeKey();
      const url = URL.createObjectURL(file);
      objectUrls.current.add(url);
      const activePrimaryExists = nextEntries.some((entry) => !entry.removed && entry.is_primary);
      nextEntries.push({
        key,
        product_image_id: null,
        draft_image_id: null,
        image_url: url,
        source: 'uploaded',
        is_primary: !activePrimaryExists,
        removed: false,
        status: 'added',
        file,
      });
      capacity -= 1;
    }
    setError(nextError);
    if (nextEntries.length !== entries.length) emit(nextEntries);
  }

  function setPrimary(key) {
    setError('');
    emit(entries.map((entry) => ({ ...entry, is_primary: !entry.removed && entry.key === key })));
  }

  function toggleRemoved(key) {
    const selected = entries.find((entry) => entry.key === key);
    if (!selected) return;
    const activeCount = entries.filter((entry) => !entry.removed).length;
    if (selected.removed && activeCount >= MAX_IMAGES) {
      setError(text.countError);
      return;
    }
    if (!selected.removed && activeCount <= 1) {
      setError(text.minimumError);
      return;
    }
    const next = entries.map((entry) => entry.key === key
      ? { ...entry, removed: !entry.removed, status: !entry.removed ? 'deleted' : entry.draft_image_id || entry.file ? 'added' : null, is_primary: !entry.removed ? false : entry.is_primary }
      : { ...entry });
    if (!selected.removed && selected.is_primary) {
      const promoted = next.find((entry) => !entry.removed);
      if (promoted) promoted.is_primary = true;
    }
    setError('');
    emit(next);
  }

  function move(key, offset) {
    const from = entries.findIndex((entry) => entry.key === key);
    const to = from + offset;
    if (from < 0 || to < 0 || to >= entries.length) return;
    const next = [...entries];
    [next[from], next[to]] = [next[to], next[from]];
    emit(next);
  }

  function dropOn(key) {
    if (!draggedKey || draggedKey === key) return;
    const from = entries.findIndex((entry) => entry.key === draggedKey);
    const to = entries.findIndex((entry) => entry.key === key);
    if (from < 0 || to < 0) return;
    const next = [...entries];
    const [entry] = next.splice(from, 1);
    next.splice(to, 0, entry);
    emit(next);
    setDraggedKey(null);
  }

  const activeCount = entries.filter((entry) => !entry.removed).length;
  const currentLightbox = entries.find((entry) => entry.key === lightbox);

  return (
    <section
      className={styles.editor}
      data-auth-theme={preferences.theme}
      lang={english ? 'en' : 'ar'}
      dir={english ? 'ltr' : 'rtl'}
      aria-labelledby={headingId}
    >
      <header className={styles.header}>
        <div>
          <h2 id={headingId}>{text.heading}</h2>
          <p>{text.description}</p>
        </div>
        <span className={styles.count}>{text.count(activeCount)}</span>
      </header>

      {entries.length === 0 ? <p className={styles.empty}>{text.empty}</p> : null}
      <ol className={styles.list}>
        {entries.map((entry, index) => {
          const label = english ? `Image ${formatCount(index + 1)}` : `الصورة ${formatCount(index + 1)}`;
          const isAdded = Boolean(entry.draft_image_id || entry.file);
          return (
            <li
              className={`${styles.item} ${entry.removed ? styles.removed : ''}`}
              key={entry.key}
              draggable
              onDragStart={(event) => {
                setDraggedKey(entry.key);
                event.dataTransfer.effectAllowed = 'move';
                event.dataTransfer.setData('text/plain', entry.key);
              }}
              onDragOver={(event) => event.preventDefault()}
              onDrop={(event) => { event.preventDefault(); dropOn(entry.key); }}
              onDragEnd={() => setDraggedKey(null)}
            >
              <button
                type="button"
                className={styles.previewButton}
                aria-label={text.openPreview(index + 1)}
                onClick={() => setLightbox(entry.key)}
              >
                {entry.image_url ? <img src={entry.image_url} alt={label} className={styles.preview} /> : <span className={styles.previewPlaceholder} aria-hidden="true" />}
              </button>
              <div className={styles.body}>
                <div className={styles.headingRow}>
                  <span className={styles.name}>{label}</span>
                  <div className={styles.badges}>
                    {isAdded ? <span className={styles.added}>{text.added}</span> : null}
                    {entry.removed ? <span className={styles.deleted}>{text.deleteRequested}</span> : null}
                    {!entry.removed && entry.is_primary ? <span className={styles.primary}>{text.primary}</span> : null}
                  </div>
                </div>
                <div className={styles.actions}>
                  {!entry.removed && !entry.is_primary ? <button type="button" onClick={() => setPrimary(entry.key)}>{text.makePrimary}</button> : null}
                  <button type="button" aria-label={`${text.previous} ${label}`} disabled={index === 0} onClick={() => move(entry.key, -1)}>{text.previous}</button>
                  <button type="button" aria-label={`${text.next} ${label}`} disabled={index === entries.length - 1} onClick={() => move(entry.key, 1)}>{text.next}</button>
                  <button type="button" className={entry.removed ? styles.restore : styles.remove} onClick={() => toggleRemoved(entry.key)}>{entry.removed ? text.restore : text.remove}</button>
                </div>
              </div>
            </li>
          );
        })}
      </ol>

      <label className={styles.upload}>
        <span>{text.upload}</span>
        <small>{text.fileHint}</small>
        <input
          ref={uploadRef}
          type="file"
          multiple
          accept="image/jpeg,image/png,image/webp"
          aria-label={text.uploadLabel}
          disabled={activeCount >= MAX_IMAGES}
          onChange={addFiles}
        />
      </label>
      {error ? <p className={styles.error} role="alert">{error}</p> : null}

      <dialog
        ref={dialogRef}
        className={styles.lightbox}
        aria-label={text.closePreview}
        onClick={(event) => { if (event.target === dialogRef.current) dialogRef.current.close(); }}
        onClose={() => setLightbox(null)}
      >
        <button type="button" className={styles.close} onClick={() => dialogRef.current?.close()}>{text.closePreview}</button>
        {currentLightbox?.image_url ? <img src={currentLightbox.image_url} alt={text.openPreview(entries.findIndex((entry) => entry.key === lightbox) + 1)} /> : null}
      </dialog>
    </section>
  );
}
