import { RotateCcw } from 'lucide-react';
import CategoryPickerField from '../CategoryPickerField.jsx';
import CategoryName from './CategoryName.jsx';
import { requestCategoryStart, requestSuggestsCategory, suggestedCategory } from './requestCategory.mjs';
import styles from './CategoryFieldB.module.css';

/**
 * Design B (#326): the category is one more editable field of the card, inside the details
 * form and prefilled with the branch suggestion. A line under it says where the value came
 * from and restores it once the reviewer changes it.
 */
export default function CategoryFieldB({ item, categories, value, onChange, english, theme }) {
  const start = requestCategoryStart(item);
  const suggests = requestSuggestsCategory(item);
  const editRequest = item.type === 'modification';

  return (
    <div className={styles.field}>
      <CategoryPickerField categories={categories} value={value} onChange={onChange} english={english} theme={theme} />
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
    </div>
  );
}
