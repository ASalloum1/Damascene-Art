import { ArrowLeft, ArrowRight, RotateCcw } from 'lucide-react';
import CategoryPickerField from '../CategoryPickerField.jsx';
import CategoryName from './CategoryName.jsx';
import { requestCategoryStart, requestSuggestsCategory, suggestedCategory } from './requestCategory.mjs';
import styles from './CategoryFieldD.module.css';

/**
 * Design D (#326): the category gets its own panel after the card details. A strip compares
 * the product's current category (edit requests), the branch suggestion and the value after
 * the decision; the picker under it sets that last value.
 */
export default function CategoryFieldD({ item, categories, value, onChange, english, theme }) {
  const start = requestCategoryStart(item);
  const suggests = requestSuggestsCategory(item);
  const editRequest = item.type === 'modification';
  const chosen = categories.find((category) => String(category.id) === value) ?? null;
  const changed = value !== start;
  const Arrow = english ? ArrowRight : ArrowLeft;
  const title = english ? 'Category' : 'التصنيف';

  return (
    <section className={styles.panel} aria-label={title}>
      <div className={styles.heading}>
        <h3>{title}</h3>
        <p>{english ? 'Compare the branch suggestion with your decision before approving.' : 'قارن اقتراح الفرع بقرارك قبل الاعتماد.'}</p>
      </div>
      <ol className={styles.strip}>
        {editRequest ? <>
          <li className={styles.cell}>
            <span className={styles.cellLabel}>{english ? 'Current' : 'الحالي'}</span>
            <CategoryName category={item.product?.category ?? null} english={english} />
          </li>
          <li className={styles.arrow} aria-hidden="true"><Arrow size={16} /></li>
        </> : null}
        <li className={styles.cell}>
          <span className={styles.cellLabel}>{english ? 'Branch suggestion' : 'اقتراح الفرع'}</span>
          {suggests
            ? <CategoryName category={suggestedCategory(item)} english={english} />
            : <span className={styles.none}>{english ? 'No change suggested' : 'لا تغيير مقترح'}</span>}
        </li>
        <li className={styles.arrow} aria-hidden="true"><Arrow size={16} /></li>
        <li className={`${styles.cell} ${changed ? styles.changedCell : ''}`}>
          <span className={styles.cellLabel}>
            {english ? 'After decision' : 'بعد القرار'}
            {changed ? <span className={styles.badge}>{english ? 'Changed' : 'معدّل'}</span> : null}
          </span>
          <CategoryName category={chosen} english={english} />
        </li>
      </ol>
      <div className={styles.decision}>
        <CategoryPickerField categories={categories} value={value} onChange={onChange} english={english} theme={theme} />
        {changed ? <button type="button" className={styles.restore} onClick={() => onChange(start)}>
          <RotateCcw size={13} aria-hidden="true" />
          {suggests
            ? (english ? 'Use the branch suggestion' : 'اعتماد اقتراح الفرع')
            : (english ? 'Keep the current category' : 'إبقاء التصنيف الحالي')}
        </button> : null}
      </div>
    </section>
  );
}
