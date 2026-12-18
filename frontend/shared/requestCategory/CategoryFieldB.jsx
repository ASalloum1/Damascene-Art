import { RotateCcw } from 'lucide-react';
import CategoryPickerField from '../CategoryPickerField.jsx';
import CategoryName from './CategoryName.jsx';
import { requestCategoryStart, requestSuggestsCategory, suggestedCategory } from './requestCategory.mjs';
import styles from './RequestCategoryField.module.css';

/**
 * The review's category field (#326, the owner's pick): one more editable field of the card,
 * inside the details form and prefilled with the branch suggestion. The line on the hint's row
 * says where the value came from and restores it once the reviewer changes it.
 */
export default function CategoryFieldB({ item, categories, value, onChange, english, theme }) {
  const start = requestCategoryStart(item);
  const suggests = requestSuggestsCategory(item);
  const editRequest = item.type === 'modification';
  const origin = (
    <p className={styles.origin}>
      {editRequest ? <>{english ? 'Current' : 'الحالي'}: <CategoryName category={item.product?.category ?? null} english={english} />{' · '}</> : null}
      {suggests
        ? <>{english ? 'Branch suggestion' : 'اقتراح الفرع'}: <CategoryName category={suggestedCategory(item)} english={english} /></>
        : (english ? 'The branch suggested no category change' : 'لم يقترح الفرع تغيير التصنيف')}
      {value !== start ? <button type="button" className={styles.restore} onClick={() => onChange(start)}>
        <RotateCcw size={13} aria-hidden="true" />
        {suggests
          ? (english ? 'Restore the suggestion' : 'استعادة اقتراح الفرع')
          : (english ? 'Restore the current category' : 'استعادة التصنيف الحالي')}
      </button> : null}
    </p>
  );

  return (
    <div className={styles.field}>
      <CategoryPickerField categories={categories} value={value} onChange={onChange} english={english} theme={theme} hintAside={origin} />
    </div>
  );
}
