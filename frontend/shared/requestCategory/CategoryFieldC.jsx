import { useState } from 'react';
import { ArrowLeft, ArrowRight, Check, Pencil } from 'lucide-react';
import CategoryPickerField from '../CategoryPickerField.jsx';
import CategoryName from './CategoryName.jsx';
import { requestCategoryStart, requestSuggestsCategory, suggestedCategory } from './requestCategory.mjs';
import styles from './CategoryFieldC.module.css';

/**
 * Design C (#326): the category reads as a fact of the request, in its summary beside the store
 * and quantity. The reviewer opens the picker in place only to change it; a changed value keeps
 * the branch suggestion it replaced in view.
 */
export default function CategoryFieldC({ item, categories, value, onChange, english, theme }) {
  const [editing, setEditing] = useState(false);
  const start = requestCategoryStart(item);
  const suggests = requestSuggestsCategory(item);
  const editRequest = item.type === 'modification';
  const chosen = categories.find((category) => String(category.id) === value) ?? null;
  const replaced = suggests ? suggestedCategory(item) : item.product?.category ?? null;
  const changed = value !== start;
  const Arrow = english ? ArrowRight : ArrowLeft;

  return (
    <div className={styles.block}>
      <div className={styles.line}>
        <span>{suggests && !changed ? (english ? 'Suggested category' : 'التصنيف المقترح') : (english ? 'Category' : 'التصنيف')}:</span>
        {editRequest && suggests ? <>
          <CategoryName category={item.product?.category ?? null} english={english} />
          <Arrow size={14} aria-label={english ? 'becomes' : 'يصبح'} />
        </> : null}
        <CategoryName category={chosen} english={english} />
        {changed ? <span className={styles.replaced}>
          {suggests ? (english ? 'instead of the branch suggestion:' : 'بدل اقتراح الفرع:') : (english ? 'instead of:' : 'بدل:')}
          <CategoryName category={replaced} english={english} />
        </span> : null}
        {editing ? null : <button type="button" className={styles.change} aria-expanded="false" onClick={() => setEditing(true)}>
          <Pencil size={13} aria-hidden="true" />{english ? 'Change' : 'تغيير'}
        </button>}
      </div>
      {editing ? <div className={styles.editor}>
        <CategoryPickerField categories={categories} value={value} onChange={onChange} english={english} theme={theme} />
        <button type="button" className={styles.change} aria-expanded="true" onClick={() => setEditing(false)}>
          <Check size={13} aria-hidden="true" />{english ? 'Done' : 'تم'}
        </button>
      </div> : null}
    </div>
  );
}
