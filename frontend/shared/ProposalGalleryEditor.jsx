import { useEffect, useId, useRef, useState } from 'react';
import { useAuthPreferences } from './authPreferencesContext.js';
import ProductGalleryGrid from './ProductGalleryGrid.jsx';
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
  const objectUrls = useRef(new Set());
  const synchronizedRevision = useRef(baseRevision);

  const text = english ? {
    heading: heading || 'Proposed product gallery',
    description: description || 'Add, arrange, and choose the primary image. Changes stay private until a reviewer approves them.',
    count: (count) => `${formatCount(count)} of ${formatCount(MAX_IMAGES)} active images`,
    empty: required ? 'Add at least one image to submit this new product.' : 'No gallery changes proposed.',
    typeError: 'Choose JPEG, PNG, or WebP images.',
    sizeError: 'Each image must be 5 MB or smaller.',
    countError: `Keep no more than ${MAX_IMAGES} active images. Remove one or more images before adding another.`,
    minimumError: 'Keep at least one active image in the proposed gallery.',
  } : {
    heading: heading || 'معرض الصور المقترح',
    description: description || 'أضف الصور ورتّبها واختر الأساسية. تبقى التغييرات خاصة حتى يعتمدها المراجع.',
    count: (count) => `${formatCount(count)} من ${formatCount(MAX_IMAGES)} صور نشطة`,
    empty: required ? 'أضف صورة واحدة على الأقل لإرسال الصنف الجديد.' : 'لا توجد تغييرات مقترحة على المعرض.',
    typeError: 'اختر صورًا بصيغة JPEG أو PNG أو WebP.',
    sizeError: 'يجب ألا يتجاوز حجم الصورة 5 ميغابايت.',
    countError: `أبقِ خمس صور نشطة كحد أقصى. احذف صورة قبل إضافة أخرى.`,
    minimumError: 'أبقِ صورة واحدة نشطة على الأقل في المعرض المقترح.',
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

  function emit(nextEntries) {
    setEntries(nextEntries);
    onChange?.(buildSubmission(nextEntries, baseFingerprint, baseRevision));
  }

  function addFiles(picked) {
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
    const next = entries.map((entry) => ({ ...entry, is_primary: !entry.removed && entry.key === key }));
    const primaryIndex = next.findIndex((entry) => entry.is_primary);
    if (primaryIndex > 0) next.unshift(next.splice(primaryIndex, 1)[0]);
    emit(next);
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
    const primaryIndex = next.findIndex((entry) => !entry.removed && entry.is_primary);
    if (primaryIndex > 0) next.unshift(next.splice(primaryIndex, 1)[0]);
    setError('');
    emit(next);
  }

  function moveTo(from, to) {
    if (from < 0 || to < 0 || from >= entries.length || to >= entries.length) return;
    const next = [...entries];
    [next[from], next[to]] = [next[to], next[from]];
    emit(next);
  }

  function reorder(keys) {
    const byKey = new Map(entries.map((entry) => [entry.key, entry]));
    const next = keys.map((key) => byKey.get(String(key))).filter(Boolean);
    if (next.length !== entries.length) return;
    const primaryIndex = next.findIndex((entry) => !entry.removed && entry.is_primary);
    if (primaryIndex > 0) next.unshift(next.splice(primaryIndex, 1)[0]);
    emit(next);
  }

  function discard(key) {
    const entry = entries.find((candidate) => candidate.key === key);
    if (!entry) return;
    if (entry.file && entry.image_url) {
      URL.revokeObjectURL(entry.image_url);
      objectUrls.current.delete(entry.image_url);
    }
    const next = entries.filter((candidate) => candidate.key !== key);
    if (entry.is_primary) {
      const promoted = next.find((candidate) => !candidate.removed);
      if (promoted) promoted.is_primary = true;
    }
    emit(next);
  }

  const activeCount = entries.filter((entry) => !entry.removed).length;
  const galleryImages = entries.map((entry, index) => ({
    id: entry.key,
    url: entry.image_url,
    label: english ? `Image ${formatCount(index + 1)}` : `الصورة ${formatCount(index + 1)}`,
    source: entry.source,
    isPrimary: entry.is_primary,
    added: Boolean(entry.draft_image_id || entry.file),
    removed: entry.removed,
  }));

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
      <ProductGalleryGrid
        images={galleryImages}
        english={english}
        uploadDisabled={activeCount >= MAX_IMAGES}
        primaryPinned
        title={text.heading}
        onFiles={addFiles}
        onMakePrimary={setPrimary}
        onRestore={toggleRemoved}
        onDelete={discard}
        onMove={moveTo}
        onReorder={reorder}
      />
      {error ? <p className={styles.error} role="alert">{error}</p> : null}
    </section>
  );
}
