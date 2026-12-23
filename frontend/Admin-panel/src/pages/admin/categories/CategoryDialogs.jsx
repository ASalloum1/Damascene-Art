import { useId, useRef, useState } from 'react';
import { AlertTriangle, Trash2 } from 'lucide-react';
import VisibilitySwitch from '../../../../../shared/VisibilitySwitch.jsx';
import { displayCategoryName } from '../../../../../shared/displayCategoryName.mjs';
import { inactiveCategoryLabel } from '../../../../../shared/inactiveCategoryLabel.mjs';
import { focusFirstInvalid } from '../../../../../shared/focusFirstInvalid.mjs';
import { useUnsavedChanges } from '../../../../../shared/unsavedChanges.js';
import Modal from '../../../components/ui/Modal.jsx';
import { formatNumber } from '../../../utils/formatters.js';
import {
  extractCategoryFieldErrors,
  productCountLabel,
} from './categoryHelpers.js';
import styles from '../CategoriesManagement.module.css';

// The approved category dialogs keep their own look on the shared Modal.
function CategoryDialog({ english, effectiveTheme, busy, asking, onClose, ...dialog }) {
  return (
    <Modal
      isOpen
      suspended={asking}
      onClose={busy ? undefined : onClose}
      closeLabel={english ? 'Close dialog' : 'إغلاق النافذة'}
      lang={english ? 'en' : 'ar'}
      dir={english ? 'ltr' : 'rtl'}
      backdropTheme={effectiveTheme}
      backdropClassName={`${styles.modalScope} ${styles.modalBackdrop}`}
      {...dialog}
    />
  );
}

export function CategoryStatusField({ english, checked, onChange, busy }) {
  const label = english ? 'Active (it and its products show in the store)' : 'مفعّل (يظهر هو ومنتجاته في المتجر)';
  return (
    <div className={styles.statusField}>
      <VisibilitySwitch
        english={english}
        label={label}
        name={label}
        checked={checked}
        busy={busy}
        onChange={() => onChange(!checked)}
      />
    </div>
  );
}

export function AddCategoryDialog({
  english,
  effectiveTheme,
  onClose,
  onSubmit,
}) {
  const formId = useId();
  const arId = useId();
  const enId = useId();
  const form = useRef(null);

  const [name, setName] = useState('');
  const [nameEn, setNameEn] = useState('');
  const [active, setActive] = useState(true);
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const edited = Boolean(name || nameEn);
  const { asking, requestClose } = useUnsavedChanges(edited, onClose);

  async function handleSubmit(event) {
    event.preventDefault();
    const trimmed = name.trim();
    if (trimmed.length < 2) {
      setErrors({ name: english ? 'Enter at least 2 characters.' : 'أدخل حرفين على الأقل.' });
      focusFirstInvalid(form);
      return;
    }
    setBusy(true);
    setErrors({});
    try {
      await onSubmit({
        name: trimmed,
        name_en: nameEn.trim() || null,
        is_active: active,
      });
    } catch (error) {
      const fieldErrors = extractCategoryFieldErrors(error, english);
      if (Object.keys(fieldErrors).length > 0) {
        setErrors(fieldErrors);
        focusFirstInvalid(form);
      } else {
        setErrors({
          form: english
            ? 'Could not save the category right now. Please try again.'
            : 'تعذّر حفظ التصنيف الآن. أعد المحاولة.',
        });
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <CategoryDialog
      english={english}
      effectiveTheme={effectiveTheme}
      busy={busy}
      asking={asking}
      onClose={requestClose}
      title={english ? 'Add New Category' : 'إضافة تصنيف جديد'}
      subtitle={english
        ? 'Arabic name is required; English name is optional.'
        : 'الاسم بالعربية مطلوب، والاسم بالإنجليزية اختياري.'}
      footer={(
        <>
          <button type="button" className={styles.secondaryBtn} onClick={requestClose} disabled={busy}>
            {english ? 'Cancel' : 'إلغاء'}
          </button>
          <button type="submit" form={formId} className={styles.primaryBtn} disabled={busy}>
            {busy
              ? (english ? 'Saving…' : 'جارٍ الحفظ…')
              : (english ? 'Add Category' : 'إضافة التصنيف')}
          </button>
        </>
      )}
    >
      <form ref={form} id={formId} className={styles.modalFields} data-edited={edited} onSubmit={handleSubmit} noValidate>
        <div className={styles.field}>
          <label htmlFor={arId} className={styles.fieldLabel}>
            {english ? 'Arabic Name (required)' : 'الاسم بالعربية (مطلوب)'}
          </label>
          <input
            id={arId}
            name="category_name"
            type="text"
            dir="auto"
            autoComplete="off"
            required
            maxLength={100}
            className={styles.input}
            value={name}
            disabled={busy}
            aria-invalid={Boolean(errors.name)}
            aria-describedby={errors.name ? `${arId}-hint ${arId}-error` : `${arId}-hint`}
            onChange={(event) => {
              setName(event.target.value);
              setErrors((current) => ({ ...current, name: null, form: null }));
            }}
          />
          <p id={`${arId}-hint`} className={styles.fieldHint}>
            {english
              ? <>Example: <bdi dir="rtl">شناتي جلد</bdi> or <bdi dir="rtl">نحاسيات</bdi></>
              : <>مثال: <bdi>شناتي جلد</bdi> أو <bdi>نحاسيات</bdi> أو <bdi>صناديق موزاييك</bdi></>}
          </p>
          {errors.name ? <span id={`${arId}-error`} role="alert" className={styles.fieldError}>{errors.name}</span> : null}
        </div>

        <div className={styles.field}>
          <label htmlFor={enId} className={styles.fieldLabel}>
            {english ? 'English Name (optional)' : 'الاسم بالإنجليزية (اختياري)'}
          </label>
          <input
            id={enId}
            name="category_name_en"
            type="text"
            dir="ltr"
            lang="en"
            autoComplete="off"
            maxLength={100}
            className={styles.input}
            value={nameEn}
            disabled={busy}
            aria-invalid={Boolean(errors.name_en)}
            aria-describedby={errors.name_en ? `${enId}-hint ${enId}-error` : `${enId}-hint`}
            onChange={(event) => {
              setNameEn(event.target.value);
              setErrors((current) => ({ ...current, name_en: null, form: null }));
            }}
          />
          <p id={`${enId}-hint`} className={styles.fieldHint}>
            {english
              ? <>If left empty, the English interface displays the Arabic name. Example: <bdi dir="ltr">Leather Bags</bdi></>
              : <>إن تركته فارغاً، تعرض الواجهة الإنجليزية الاسم العربي. مثال: <bdi dir="ltr">Leather Bags</bdi></>}
          </p>
          {errors.name_en ? <span id={`${enId}-error`} role="alert" className={styles.fieldError}>{errors.name_en}</span> : null}
        </div>

        <CategoryStatusField english={english} checked={active} onChange={setActive} busy={busy} />

        {errors.form ? <span role="alert" className={styles.fieldError}>{errors.form}</span> : null}
      </form>
    </CategoryDialog>
  );
}

export function DeleteCategoryDialog({
  category,
  otherCategories,
  english,
  effectiveTheme,
  onClose,
  onConfirm,
}) {
  const targetId = useId();
  const [targetCategoryId, setTargetCategoryId] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const { asking } = useUnsavedChanges(false, onClose);

  const count = Number(category.products_count || 0);
  const hasProducts = count > 0;
  const shownName = displayCategoryName(category, english);

  async function handleConfirm() {
    setBusy(true);
    setError('');
    try {
      await onConfirm(category, targetCategoryId ? Number(targetCategoryId) : null);
    } catch (deleteError) {
      const fieldErrors = extractCategoryFieldErrors(deleteError, english);
      setError(
        fieldErrors.target_category_id
        || (english ? 'Could not delete the category right now. Please try again.' : 'تعذّر حذف التصنيف الآن. أعد المحاولة.'),
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <CategoryDialog
      english={english}
      effectiveTheme={effectiveTheme}
      busy={busy}
      asking={asking}
      onClose={onClose}
      title={english ? 'Delete Category' : 'حذف التصنيف'}
      subtitle={<bdi>{shownName}</bdi>}
      footer={(
        <>
          <button type="button" className={styles.secondaryBtn} onClick={onClose} disabled={busy}>
            {english ? 'Cancel' : 'إلغاء'}
          </button>
          <button type="button" className={styles.dangerBtn} onClick={handleConfirm} disabled={busy}>
            <Trash2 size={14} aria-hidden="true" />
            <span>
              {busy
                ? (english ? 'Deleting…' : 'جارٍ الحذف…')
                : hasProducts
                  ? (english ? 'Move Products & Delete' : 'نقل المنتجات وحذف التصنيف')
                  : (english ? 'Delete Category' : 'حذف التصنيف')}
            </span>
          </button>
        </>
      )}
    >
      <div className={styles.modalFields}>
        {hasProducts ? (
          <>
            <div className={styles.warningBox} role="status">
              <AlertTriangle size={18} className={styles.warningBoxIcon} aria-hidden="true" />
              <div>
                {english ? (
                  <>
                    This category currently holds <strong>{productCountLabel(count, true)}</strong>.
                    Products are never deleted when a category is removed; choose where to move them first.
                  </>
                ) : (
                  <>
                    يحتوي هذا التصنيف حالياً على <strong>{productCountLabel(count, false, { afterPreposition: true })}</strong>.
                    لا يُحذف أي منتج عند حذف التصنيف؛ اختر الوجهة التي ستُنقل إليها المنتجات قبل التأكيد.
                  </>
                )}
              </div>
            </div>

            <div className={styles.field}>
              <label htmlFor={targetId} className={styles.fieldLabel}>
                {english
                  ? `Move ${productCountLabel(count, true)} to`
                  : `نقل المنتجات (${formatNumber(count)}) إلى`}
              </label>
              <select
                id={targetId}
                name="target_category_id"
                className={styles.selectInput}
                value={targetCategoryId}
                disabled={busy}
                onChange={(event) => setTargetCategoryId(event.target.value)}
              >
                <option value="">
                  {english ? 'Uncategorized (default)' : 'غير مصنف (افتراضي)'}
                </option>
                {/* Staff pickers mark an inactive category and keep it selectable (#324). */}
                {otherCategories.map((item) => (
                  <option key={item.id} value={String(item.id)}>
                    {`${displayCategoryName(item, english)}${item.is_active === false ? ` ${inactiveCategoryLabel(english)}` : ''} (${formatNumber(item.products_count)})`}
                  </option>
                ))}
              </select>
              <p className={styles.fieldHint}>
                {english
                  ? 'Confirming moves all products in one step and deletes this category.'
                  : 'تأكيد الحذف ينقل جميع المنتجات بخطوة واحدة ثم يحذف التصنيف.'}
              </p>
            </div>
          </>
        ) : (
          <p className={styles.fieldHint}>
            {english ? (
              <>
                Category <bdi>{shownName}</bdi> has 0 products. Deleting it removes it from the catalog and storefront order immediately.
              </>
            ) : (
              <>
                التصنيف <bdi>{shownName}</bdi> فارغ (0 منتجات). حذفه يزيله من الكتالوج وترتيب المتجر مباشرة.
              </>
            )}
          </p>
        )}

        {error ? <span role="alert" className={styles.fieldError}>{error}</span> : null}
      </div>
    </CategoryDialog>
  );
}
