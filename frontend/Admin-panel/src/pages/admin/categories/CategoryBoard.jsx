// The categories in the order customers see them. The same rows are put in order: only the buttons at their end change.
import { useEffect, useMemo, useRef, useState } from 'react';
import { DndContext, PointerSensor, closestCenter, useSensor, useSensors } from '@dnd-kit/core';
import { SortableContext, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { ArrowDown, ArrowUp, ArrowUpDown, Check, CircleAlert, FolderTree, GripVertical, Pencil, Plus, Trash2 } from 'lucide-react';
import { displayCategoryName } from '../../../../../shared/displayCategoryName.mjs';
import { focusWasLost } from '../../../../../shared/focusWasLost.js';
import { pressedRow } from '../../../../../shared/pressedRow.mjs';
import Button from '../../../../../shared/ui/Button.jsx';
import c from '../../../../../shared/ui/controls.module.css';
import EmptyList from '../../../../../shared/ui/EmptyList.jsx';
import Hint from '../../../../../shared/ui/Hint.jsx';
import { toLatinNum } from '../../../../../shared/ui/latin.mjs';
import PageActions from '../../../../../shared/ui/PageActions.jsx';
import SearchInput from '../../../../../shared/ui/SearchInput.jsx';
import t from '../../../../../shared/ui/table.module.css';
import Thumb from '../../../../../shared/ui/Thumb.jsx';
import Tip from '../../../../../shared/ui/Tip.jsx';
import VisibilitySwitch from '../../../../../shared/VisibilitySwitch.jsx';
import { resolveImageUrl } from '../../../utils/imageUrl.js';
import { REORDER_RESULT, UNCATEGORIZED_FILTER_KEY, moveItemByOffset, productCountLabel } from './categoryHelpers.js';
import s from '../CategoriesManagement.module.css';

const matching = (categories, search, lang) => {
  const query = search.trim().toLocaleLowerCase(lang);
  return query ? categories.filter((item) => `${item.name} ${item.name_en ?? ''}`.toLocaleLowerCase(lang).includes(query)) : categories;
};
const photoOf = (products = []) => resolveImageUrl(products.find((product) => product.image)?.image);

// Dragging is for the pointer only, so the library has nothing to tell a screen reader; the arrows say each move.
const say = () => undefined;
const SILENT = { announcements: { onDragStart: say, onDragOver: say, onDragEnd: say, onDragCancel: say }, screenReaderInstructions: { draggable: '' } };

/** The picture, the name in the reader's language, and the other one under it. */
function Name({ products, name, under, quiet }) {
  return (
    <div className={s.name}>
      <Thumb src={photoOf(products)} glyph={FolderTree} />
      <div>
        <strong><bdi>{name}</bdi></strong>
        <small data-quiet={quiet || undefined}>{under}</small>
      </div>
    </div>
  );
}

function Products({ count, name, english, onOpen }) {
  const text = productCountLabel(count, english);
  return count > 0
    ? <button type="button" className={s.products} onClick={onOpen} aria-label={english ? `${text} in ${name}: open them` : `${text} في ${name}: افتحها`}>{text}</button>
    : <span className={s.quiet}>{text}</span>;
}

function Row({ category, index, total, english, ordering, switching, onMove, onEdit, onDelete, onToggle, onOpenProducts }) {
  const { listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id: category.id, disabled: !ordering });
  const tx = (ar, en) => (english ? en : ar);
  const name = displayCategoryName(category, english);
  const other = english && category.name_en ? category.name : category.name_en;
  const count = Number(category.products_count);
  const seen = Number(category.shop_products_count);
  const saving = switching !== undefined;
  const shown = switching ?? category.is_active;

  return (
    <tr
      ref={setNodeRef} style={{ transform: CSS.Translate.toString(transform), transition }} data-testid={`category-row-${category.id}`}
      data-dragging={isDragging || undefined} onClick={ordering || saving ? undefined : (event) => { if (pressedRow(event)) onEdit(category); }}
    >
      <td className={s.place}>{toLatinNum(index + 1)}</td>
      <td className={s.who}>
        <Name products={category.preview_products} name={name} quiet={!other} under={other ? <bdi dir={english ? 'rtl' : 'ltr'}>{other}</bdi> : tx('بدون اسم إنجليزي', 'No English name')} />
      </td>
      <td className={s.count}><Products count={count} name={name} english={english} onOpen={() => onOpenProducts(category.name)} /></td>
      <td className={s.seen}>
        {!category.is_active ? <span className={s.quiet}>—</span>
          : seen > 0 ? <><span className={s.word}>{tx('المعروض للعملاء الآن: ', 'On show to customers now: ')}</span>{productCountLabel(seen, english)}</>
            : <span className={s.warns}><CircleAlert size={16} strokeWidth={1.75} aria-hidden="true" />{tx('ينتظر منتجاً متوفراً ليظهر', 'Waits for an available product to show')}</span>}
      </td>
      <td className={s.shown}>
        {ordering ? <span className={s.quiet}>{category.is_active ? tx('ظاهر', 'Shown') : tx('مخفي', 'Hidden')}</span> : (
          <VisibilitySwitch english={english} name={tx(`ظهور ${name} في المتجر`, `Show ${name} in the store`)} checked={shown} busy={saving} onChange={() => onToggle(category)} />
        )}
      </td>
      <td className={`${t.edge} ${s.does}`}>
        {ordering ? (
          <span className={t.actions}>
            <button type="button" className={c.icon} data-move="-1" disabled={index === 0} aria-label={tx(`تحريك ${name} للأعلى`, `Move ${name} up`)} onClick={() => onMove(category, index, -1)}>
              <ArrowUp size={18} strokeWidth={1.75} aria-hidden="true" />
            </button>
            <button type="button" className={c.icon} data-move="1" disabled={index === total - 1} aria-label={tx(`تحريك ${name} للأسفل`, `Move ${name} down`)} onClick={() => onMove(category, index, 1)}>
              <ArrowDown size={18} strokeWidth={1.75} aria-hidden="true" />
            </button>
            {/* For the pointer only: the keyboard has the arrows beside it. */}
            <span ref={setActivatorNodeRef} className={s.grip} title={tx('اسحب لتغيير الترتيب', 'Drag to reorder')} {...listeners}><GripVertical size={18} strokeWidth={1.75} aria-hidden="true" /></span>
          </span>
        ) : (
          <span className={t.actions}>
            <Tip text={tx('تعديل', 'Edit')}>
              <button type="button" className={c.icon} data-edit={category.id} disabled={saving} aria-label={tx(`تعديل ${name}`, `Edit ${name}`)} onClick={() => onEdit(category)}><Pencil size={18} strokeWidth={1.75} aria-hidden="true" /></button>
            </Tip>
            <Tip text={tx('حذف', 'Delete')}>
              <button type="button" className={c.icon} disabled={saving} aria-label={tx(`حذف ${name}`, `Delete ${name}`)} onClick={() => onDelete(category)}><Trash2 size={18} strokeWidth={1.75} aria-hidden="true" /></button>
            </Tip>
          </span>
        )}
      </td>
    </tr>
  );
}

/**
 * @param {object|null} list — the server's answer; null while it is read for the first time
 * @param {Object<number, boolean>} switching — the state that is being saved, by category id
 * @param {(ids: number[]) => Promise<string>} onReorder — one of REORDER_RESULT
 * @param {(category: string) => void} onOpenProducts — the category's Arabic name, or the key of the products without one
 */
export default function CategoryBoard({ list, english, savingOrder, switching, onAdd, onEdit, onDelete, onToggle, onReorder, onOpenProducts }) {
  const tx = (ar, en) => (english ? en : ar);
  const lang = english ? 'en' : 'ar';
  const [search, setSearch] = useState('');
  // The order that is being made; null outside it.
  const [draft, setDraft] = useState(null);
  const [said, setSaid] = useState('');
  const body = useRef(null);
  const moved = useRef(null);
  const reorder = useRef(null);
  const wasOrdering = useRef(false);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }));

  const categories = useMemo(() => list?.categories ?? [], [list]);
  const places = useMemo(() => new Map(categories.map((item, index) => [item.id, index])), [categories]);
  const ordering = draft !== null;
  const rows = draft ?? matching(categories, search, lang);
  const changed = ordering && draft.some((item, index) => categories[index]?.id !== item.id);
  const loose = list ? { count: Number(list.uncategorized_count), seen: Number(list.uncategorized_shop_count) } : null;
  const looseName = displayCategoryName(null, english);
  const showsLoose = loose && !ordering && looseName.toLocaleLowerCase(lang).includes(search.trim().toLocaleLowerCase(lang));

  // The row moves away from under the focus: its button keeps it, or the other one at the end of the list.
  useEffect(() => {
    if (!moved.current) return;
    const { id, step } = moved.current;
    moved.current = null;
    const buttons = [...(body.current?.querySelectorAll(`[data-testid="category-row-${id}"] [data-move]`) ?? [])];
    (buttons.find((button) => button.dataset.move === String(step) && !button.disabled) ?? buttons.find((button) => !button.disabled))?.focus();
  }, [draft]);

  // Starting and ending the order take away the button that was pressed.
  useEffect(() => {
    if (wasOrdering.current === ordering) return;
    wasOrdering.current = ordering;
    if (!focusWasLost()) return;
    (ordering ? body.current?.querySelector('[data-move]:not(:disabled)') : reorder.current)?.focus();
  }, [ordering]);

  function move(category, index, step) {
    moved.current = { id: category.id, step };
    setDraft((current) => moveItemByOffset(current, index, step));
    setSaid(tx(`${displayCategoryName(category, false)}: المرتبة ${index + step + 1} من ${rows.length}`, `${displayCategoryName(category, true)}: place ${index + step + 1} of ${rows.length}`));
  }
  function drop({ active, over }) {
    if (!over || active.id === over.id) return;
    setDraft((current) => {
      const from = current.findIndex((item) => item.id === active.id);
      return moveItemByOffset(current, from, current.findIndex((item) => item.id === over.id) - from);
    });
  }
  async function save() {
    // A failed save keeps the order that was made, to be saved again.
    if (await onReorder(draft.map((item) => item.id)) !== REORDER_RESULT.failed) setDraft(null);
  }

  return (
    <section className={s.board} data-testid="category-board" data-ordering={ordering || undefined} aria-label={ordering ? tx('وضع إعادة الترتيب', 'Reorder Categories') : tx('التصنيفات', 'Categories')} aria-busy={!list}>
      {ordering ? (
        <div className={`${t.selection} ${s.selection}`} data-edited={changed}>
          <span>{tx('اسحب التصنيف من مقبضه أو حرّكه بالأسهم. العملاء يرون الترتيب الجديد بعد الحفظ.', 'Drag a category by its handle or move it with the arrows. Customers see the new order after you save.')}</span>
          <span>
            <Button size="sm" icon={Check} loading={savingOrder} disabled={!changed} onClick={save}>{tx('حفظ الترتيب', 'Save Order')}</Button>
            <Button size="sm" variant="ghost" disabled={savingOrder} onClick={() => setDraft(null)}>{tx('إلغاء', 'Cancel')}</Button>
          </span>
          <span className="visually-hidden" role="status">{said}</span>
        </div>
      ) : (
        <div className={s.tools}>
          <div className={s.search}>
            <SearchInput name="category_search" lang={lang} label={tx('ابحث في التصنيفات', 'Search categories')} placeholder={tx('ابحث في التصنيفات…', 'Search categories…')} value={search} onChange={setSearch} />
          </div>
          <PageActions>
            <Button ref={reorder} variant="outline" icon={ArrowUpDown} disabled={categories.length < 2} onClick={() => { setSearch(''); setSaid(''); setDraft(categories); }}>{tx('وضع إعادة الترتيب', 'Reorder Categories')}</Button>
            <Button icon={Plus} data-testid="add-category-btn" disabled={!list} onClick={onAdd}>{tx('إضافة تصنيف', 'Add Category')}</Button>
          </PageActions>
        </div>
      )}

      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={drop} accessibility={SILENT}>
        <SortableContext items={rows} strategy={verticalListSortingStrategy}>
          <div className={t.card}>
            <div className={t.scroll}>
              <table className={`${t.table} ${t.sticky} ${s.table}`}>
                <thead>
                  <tr>
                    <th scope="col">{tx('الترتيب', 'Order')}</th>
                    <th scope="col">{tx('التصنيف', 'Category')}</th>
                    <th scope="col">{tx('المنتجات', 'Products')}</th>
                    <th scope="col"><span className={s.head}>{tx('المعروض للعملاء الآن', 'On show to customers now')}
                      <Hint label={tx('ماذا يعدّ هذا الرقم', 'What this number counts')}>{tx('منتجات التصنيف الظاهرة والمتوفرة للشراء. لا يُعدّ ما أُخفي منها أو نفد. وتصنيف ليس فيه منتج متوفر لا يظهر للعملاء أبداً.', 'The products of the category that are shown and available to buy, without the hidden and the sold-out ones. Customers never see a category with nothing available in it.')}</Hint>
                    </span></th>
                    <th scope="col"><span className={s.head}>{tx('الظهور', 'Visibility')}
                      <Hint label={tx('ماذا يفعل إخفاء التصنيف', 'What hiding a category does')}>{tx('إخفاء التصنيف يخفي معه كل منتجاته عن العملاء في الحال، ولا يستطيع أحد شراء ما وضعه في سلّته منها حتى تظهره من جديد. البيع في الفروع لا يتأثر.', 'Hiding a category hides all its products from customers at once, and nobody can buy those already in a cart until you show it again. Selling in the branches does not change.')}</Hint>
                    </span></th>
                    <th scope="col" className={t.edge}><span className="visually-hidden">{tx('الإجراءات', 'Actions')}</span></th>
                  </tr>
                </thead>
                <tbody ref={body}>
                  {!list ? Array.from({ length: 6 }, (_, row) => (
                    <tr key={row}>{Array.from({ length: 6 }, (_cell, cell) => <td key={cell}><div className={`${t.skeleton} skeleton-shimmer`} style={{ inlineSize: `${40 + ((row * 17 + cell * 31) % 45)}%` }} /></td>)}</tr>
                  )) : null}
                  {list && rows.length === 0 && search && !showsLoose ? (
                    <tr className={t.blank}><td colSpan={6}>
                      <EmptyList icon={FolderTree} english={english} filtered={Boolean(search)} onClear={() => setSearch('')} noMatch={tx('لا توجد تصنيفات مطابقة', 'No categories match')} none="" />
                    </td></tr>
                  ) : null}
                  {list && categories.length === 0 && !search ? (
                    <tr className={t.blank}><td colSpan={6}>
                      <EmptyList icon={FolderTree} english={english} filtered={false} none={tx('لا توجد تصنيفات بعد', 'No categories yet')}
                        hint={tx('تُعرض المنتجات في المتجر حسب تصنيفها.', 'Products are grouped by category in the store.')} actionLabel={tx('إضافة تصنيف', 'Add Category')} onAction={onAdd} />
                    </td></tr>
                  ) : null}
                  {rows.map((category, index) => (
                    <Row
                      key={category.id} category={category} index={ordering ? index : places.get(category.id)} total={rows.length} english={english} ordering={ordering}
                      switching={switching[category.id]} onMove={move} onEdit={onEdit} onDelete={onDelete} onToggle={onToggle} onOpenProducts={onOpenProducts}
                    />
                  ))}
                  {showsLoose ? (
                    <tr className={s.loose} data-testid="uncategorized-fixed-row">
                      <td className={s.place} />
                      <td className={s.who}><Name products={list.uncategorized_preview_products} name={looseName} quiet under={tx('منتجات بلا تصنيف، يجدها العملاء في «كل المنتجات» وفي البحث', 'Products without a category: customers find them in “All products” and in the search')} /></td>
                      <td className={s.count}><Products count={loose.count} name={looseName} english={english} onOpen={() => onOpenProducts(UNCATEGORIZED_FILTER_KEY)} /></td>
                      <td className={s.seen}><span className={s.word}>{tx('المعروض للعملاء الآن: ', 'On show to customers now: ')}</span>{productCountLabel(loose.seen, english)}</td>
                      <td className={s.shown} />
                      <td className={s.does} />
                    </tr>
                  ) : null}
                </tbody>
              </table>
            </div>
          </div>
        </SortableContext>
      </DndContext>
    </section>
  );
}
