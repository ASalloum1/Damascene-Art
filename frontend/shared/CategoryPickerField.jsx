import { useId } from 'react';
import { displayCategoryName } from './displayCategoryName.mjs';
import { inactiveCategoryLabel } from './inactiveCategoryLabel.mjs';
import c from './ui/controls.module.css';
import { PickList } from './ui/PickField.jsx';
import styles from './CategoryPickerField.module.css';

/** The category of a product (#325): found by its Arabic or its English name, or left open as «غير مصنف». */
export default function CategoryPickerField({
  categories = [],
  value = '',
  onChange,
  english = false,
  disabled = false,
  error = null,
  // Optional content on the hint's row, before it; the hint then sits at the row's end.
  hintAside = null,
}) {
  const fieldId = useId();
  const hintId = useId();
  const errorId = useId();
  const hint = english
    ? 'Leave as Uncategorized if this product does not belong to a category yet.'
    : 'اتركه «غير مصنف» إذا لم يُحدّد لهذا المنتج تصنيف بعد.';
  const inactive = <span>{inactiveCategoryLabel(english)}</span>;
  const options = [
    { value: '', label: english ? 'Uncategorized' : 'غير مصنف', detail: english ? 'Leave product without a category' : 'ترك المنتج بدون تصنيف' },
    ...categories.map((category) => {
      const other = english ? category.name_en && category.name : category.name_en;
      return {
        value: String(category.id),
        label: displayCategoryName(category, english),
        note: category.is_active === false ? inactive : null,
        detail: other ? <bdi dir={english ? 'rtl' : 'ltr'}>{other}</bdi> : null,
        count: category.products_count,
        find: `${category.name} ${category.name_en ?? ''}`,
      };
    }),
  ];

  return (
    <div className={c.group} data-testid="category-picker-field">
      <label htmlFor={fieldId} className={styles.label}>
        {english ? 'Category (optional)' : 'التصنيف (اختياري)'}
      </label>

      <PickList
        id={fieldId}
        testId="category-picker-searchable"
        options={options}
        value={String(value ?? '')}
        onChange={onChange}
        disabled={disabled}
        describedBy={error ? `${hintId} ${errorId}` : hintId}
        invalid={Boolean(error)}
        searchLabel={english ? 'Search categories' : 'ابحث في التصنيفات'}
        empty={(typed) => (english ? <>No category matches “{typed}”.</> : <>لا يوجد تصنيف مطابق لـ «{typed}».</>)}
        clearLabel={english ? 'Clear category selection' : 'إلغاء اختيار التصنيف'}
      />

      {hintAside ? (
        <div className={styles.hintRow}>
          {hintAside}
          <p id={hintId} className={`${styles.hint} ${styles.hintEnd}`}>{hint}</p>
        </div>
      ) : <p id={hintId} className={styles.hint}>{hint}</p>}

      {error ? <span id={errorId} role="alert" className={c.error}>{error}</span> : null}
    </div>
  );
}
