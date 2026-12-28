import { useRef, useState } from 'react';
import { countWords } from '../../../../../shared/countWords.mjs';
import { displayCategoryName } from '../../../../../shared/displayCategoryName.mjs';
import { draftChanged } from '../../../../../shared/draftChanged.mjs';
import { focusFirstInvalid } from '../../../../../shared/focusFirstInvalid.mjs';
import { inactiveCategoryLabel } from '../../../../../shared/inactiveCategoryLabel.mjs';
import { toLatinNum } from '../../../../../shared/ui/latin.mjs';
import { useUnsavedChanges } from '../../../../../shared/unsavedChanges.js';
import VisibilitySwitch from '../../../../../shared/VisibilitySwitch.jsx';
import Button from '../../../components/ui/Button.jsx';
import ConfirmModal from '../../../components/ui/ConfirmModal.jsx';
import InputField from '../../../components/ui/InputField.jsx';
import Modal from '../../../components/ui/Modal.jsx';
import SelectField from '../../../components/ui/SelectField.jsx';
import { extractCategoryFieldErrors, hidingEffect, moveEffect, productCountLabel } from './categoryHelpers.js';
import s from '../CategoriesManagement.module.css';

const FIELD = { name: 'name', name_en: 'nameEn' };

/** Hiding a category takes its products out of the store, so it asks first: from its switch and from its window. */
export function HideCategoryQuestion({ category, english, hiding, onClose, onConfirm }) {
  return (
    <ConfirmModal
      isOpen onClose={onClose} onConfirm={onConfirm} loading={hiding}
      title={<>{english ? 'Hide Category' : 'إخفاء التصنيف'} <bdi>{displayCategoryName(category, english)}</bdi></>} message={hidingEffect(category, english)}
      confirmLabel={english ? 'Hide Category' : 'إخفاء التصنيف'} cancelLabel={english ? 'Cancel' : 'إلغاء'}
    />
  );
}

/**
 * The window that adds a category or changes one.
 *
 * @param {object | null} category — null adds one
 * @param {(category: object | null, payload: object) => Promise<void>} onSave — closes the window itself; throws what the server refused
 */
export function CategoryForm({ category, english, onClose, onSave }) {
  const tx = (ar, en) => (english ? en : ar);
  const isNew = category === null;
  const [start] = useState(() => ({ name: category?.name ?? '', nameEn: category?.name_en ?? '', active: category?.is_active ?? true }));
  const [form, setForm] = useState(start);
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const [asking, setAsking] = useState(false);
  const element = useRef(null);
  const edited = draftChanged(form, start);
  const changes = useUnsavedChanges(edited, onClose);
  const count = Number(category?.products_count ?? 0);

  function update(field, value) {
    setForm((current) => ({ ...current, [field]: value }));
    setErrors((current) => ({ ...current, [field]: undefined, form: undefined }));
  }

  function submit(event) {
    event.preventDefault();
    const name = form.name.trim();
    if (name.length < 2) {
      setErrors((current) => ({ ...current, name: tx('أدخل حرفين على الأقل.', 'Enter at least 2 characters.') }));
      focusFirstInvalid(element);
      return;
    }
    if (start.active && !form.active && !isNew) setAsking(true);
    else save();
  }

  async function save() {
    setSaving(true);
    try {
      await onSave(category, { name: form.name.trim(), name_en: form.nameEn.trim() || null, is_active: form.active });
    } catch (error) {
      console.error(`CategoryForm.save: ${isNew ? 'create' : `update ${category.id}`} failed`, { status: error?.status, message: error?.message });
      const refused = Object.entries(extractCategoryFieldErrors(error, english)).filter(([field]) => FIELD[field]).map(([field, text]) => [FIELD[field], text]);
      setErrors(refused.length ? Object.fromEntries(refused) : { form: tx('تعذّر حفظ التصنيف الآن. أعد المحاولة.', 'Could not save the category right now. Please try again.') });
      setSaving(false);
      setAsking(false);
      focusFirstInvalid(element);
    }
  }

  // What saving does to the products, next to the switch that does it.
  let effect = null;
  if (!isNew && count > 0 && form.active !== start.active) {
    effect = form.active
      ? tx('بعد الحفظ يرى العملاء هذا التصنيف وما يتوفر من منتجاته.', 'After saving, customers see this category and its available products.')
      : tx(`بعد الحفظ يختفي التصنيف عن العملاء مع كل منتجاته: ${countWords('product', count, 'ar')}.`, `After saving, the category is hidden from customers with its products: ${countWords('product', count, 'en')}.`);
  }
  const status = form.active ? tx('ظاهر للعملاء مع منتجاته', 'Shown to customers with its products') : tx('مخفي عن العملاء مع منتجاته', 'Hidden from customers with its products');

  return (
    <>
      <Modal
        isOpen suspended={asking} size="sm" onClose={saving ? undefined : changes.requestClose} closeLabel={tx('إغلاق النافذة', 'Close dialog')} lang={english ? 'en' : 'ar'} dir={english ? 'ltr' : 'rtl'}
        title={isNew ? tx('إضافة تصنيف جديد', 'Add New Category') : tx('تعديل التصنيف', 'Edit Category')}
        footer={(
          <>
            <Button variant="ghost" onClick={changes.requestClose} disabled={saving}>{tx('إلغاء', 'Cancel')}</Button>
            <Button type="submit" form="category-form" loading={saving}>{isNew ? tx('إضافة التصنيف', 'Add Category') : tx('حفظ التعديلات', 'Save changes')}</Button>
          </>
        )}
      >
        <form ref={element} id="category-form" className={s.form} data-edited={edited} onSubmit={submit} noValidate>
          <InputField
            label={tx('الاسم بالعربية', 'Arabic Name')} name="name" required maxLength={100} autoComplete="off" value={form.name} error={errors.name} disabled={saving}
            onChange={(event) => update('name', event.target.value)}
          />
          <InputField
            label={tx('الاسم بالإنجليزية (اختياري)', 'English Name (optional)')} name="name_en" dir="ltr" lang="en" maxLength={100} autoComplete="off" value={form.nameEn} error={errors.nameEn} disabled={saving}
            hint={tx('إن تركته فارغاً، يُترجم الاسم العربي تلقائياً في الموقع الإنجليزي.', 'If you leave it empty, the English site translates the Arabic name by itself.')}
            onChange={(event) => update('nameEn', event.target.value)}
          />
          <div>
            <VisibilitySwitch english={english} label={status} name={tx('ظهور التصنيف ومنتجاته للعملاء', 'Show the category and its products to customers')} checked={form.active} busy={saving} onChange={() => update('active', !form.active)} />
            {effect ? <p className={s.effect} role="status">{effect}</p> : null}
          </div>
          {errors.form ? <p role="alert" className={s.wrong}>{errors.form}</p> : null}
        </form>
      </Modal>
      {asking ? <HideCategoryQuestion category={category} english={english} hiding={saving} onClose={() => setAsking(false)} onConfirm={save} /> : null}
    </>
  );
}

/** The question before a category is deleted: its products stay, so it asks where they go and says what customers see after it. */
export function DeleteCategoryQuestion({ category, others, english, onClose, onConfirm }) {
  const tx = (ar, en) => (english ? en : ar);
  const [targetId, setTargetId] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState('');
  const count = Number(category.products_count);
  const target = others.find((item) => String(item.id) === targetId) ?? null;
  const name = displayCategoryName(category, english);

  async function confirm() {
    setDeleting(true);
    setError('');
    try {
      await onConfirm(category, target);
    } catch (failure) {
      console.error('DeleteCategoryQuestion.confirm failed', { id: category.id, status: failure?.status, message: failure?.message });
      setError(extractCategoryFieldErrors(failure, english).target_category_id ?? tx('تعذّر حذف التصنيف الآن. أعد المحاولة.', 'Could not delete the category right now. Please try again.'));
      setDeleting(false);
    }
  }

  return (
    <ConfirmModal
      isOpen onClose={onClose} onConfirm={confirm} loading={deleting} focusCancel title={<>{tx('حذف التصنيف', 'Delete Category')} <bdi>{name}</bdi></>}
      message={count
        ? tx(`يحتوي هذا التصنيف على ${productCountLabel(count, false, { afterPreposition: true })}. لا يُحذف أي منتج: تنتقل كلها إلى المكان الذي تختاره.`, `This category holds ${productCountLabel(count, true)}. No product is deleted: they all move to the place you choose.`)
        : tx('هذا التصنيف فارغ، ولا يتأثر أي منتج بحذفه.', 'This category is empty, so no product changes.')}
      confirmLabel={count ? tx('نقل المنتجات وحذف التصنيف', 'Move Products & Delete') : tx('حذف التصنيف', 'Delete Category')} cancelLabel={tx('إلغاء', 'Cancel')}
    >
      {count ? (
        <SelectField
          label={tx(`نقل المنتجات (${toLatinNum(count)}) إلى`, `Move ${productCountLabel(count, true)} to`)} name="target_category_id" value={targetId} disabled={deleting}
          onChange={(event) => setTargetId(event.target.value)} warning={moveEffect(category, target, english)}
          options={[
            { value: '', label: tx('غير مصنف (افتراضي)', 'Uncategorized (default)') },
            // Staff pickers mark a hidden category and keep it selectable (#324).
            ...others.map((item) => ({ value: String(item.id), label: `${displayCategoryName(item, english)}${item.is_active ? '' : ` ${inactiveCategoryLabel(english)}`} (${toLatinNum(item.products_count)})` })),
          ]}
        />
      ) : null}
      {error ? <p role="alert" className={s.wrong}>{error}</p> : null}
    </ConfirmModal>
  );
}
