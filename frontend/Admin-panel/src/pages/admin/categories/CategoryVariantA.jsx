import { useMemo, useState } from 'react';
import {
  DndContext,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
} from '@dnd-kit/core';
import {
  SortableContext,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import {
  ArrowDown,
  ArrowUp,
  ExternalLink,
  GripVertical,
  Lock,
  Pencil,
  Search,
  Trash2,
} from 'lucide-react';
import { formatNumber } from '../../../utils/formatters.js';
import {
  UNCATEGORIZED_FILTER_KEY,
  displayCategoryName,
  moveItemByOffset,
  productCountLabel,
} from './categoryHelpers.js';
import styles from '../CategoriesManagement.module.css';

function SortableCategoryRow({
  category,
  index,
  total,
  totalProducts,
  canReorder,
  busyReorder,
  english,
  onMove,
  onEdit,
  onDelete,
  onOpenProducts,
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: category.id, disabled: !canReorder || busyReorder });

  const rowStyle = {
    transform: CSS.Translate.toString(transform),
    transition,
  };

  const primaryName = displayCategoryName(category, english);
  const secondaryName = english
    ? (category.name_en ? category.name : null)
    : (category.name_en || null);
  const count = Number(category.products_count || 0);
  const sharePct = totalProducts > 0 ? Math.min(100, Math.round((count / totalProducts) * 100)) : 0;

  return (
    <tr ref={setNodeRef} style={rowStyle} data-dragging={isDragging || undefined} data-testid={`category-row-${category.id}`}>
      <td>
        <div className={styles.orderCell}>
          <button
            type="button"
            ref={setActivatorNodeRef}
            className={styles.dragHandle}
            disabled={!canReorder || busyReorder}
            aria-label={english
              ? `Drag to reorder ${primaryName}`
              : `اسحب لتغيير ترتيب ${primaryName}`}
            title={canReorder
              ? (english ? 'Drag to reorder' : 'اسحب لإعادة الترتيب')
              : (english ? 'Clear search and filters to reorder' : 'امسح البحث والتصفية لإعادة الترتيب')}
            {...attributes}
            {...listeners}
          >
            <GripVertical size={16} aria-hidden="true" />
          </button>
          <span className={styles.rankBadge}>{formatNumber(index + 1)}</span>
          <button
            type="button"
            className={styles.iconStepBtn}
            disabled={!canReorder || busyReorder || index === 0}
            aria-label={english ? `Move ${primaryName} up` : `تحريك ${primaryName} للأعلى`}
            onClick={() => onMove(index, -1)}
          >
            <ArrowUp size={14} aria-hidden="true" />
          </button>
          <button
            type="button"
            className={styles.iconStepBtn}
            disabled={!canReorder || busyReorder || index === total - 1}
            aria-label={english ? `Move ${primaryName} down` : `تحريك ${primaryName} للأسفل`}
            onClick={() => onMove(index, 1)}
          >
            <ArrowDown size={14} aria-hidden="true" />
          </button>
        </div>
      </td>
      <td>
        <div className={styles.nameStack}>
          <span className={styles.categoryPrimaryName}>
            <bdi>{primaryName}</bdi>
          </span>
          {secondaryName ? (
            <span className={styles.categorySecondaryName}>
              <bdi dir={english ? 'rtl' : 'ltr'}>{secondaryName}</bdi>
            </span>
          ) : (
            <span className={styles.categorySecondaryName}>
              {english ? 'No English name (uses Arabic)' : 'بدون اسم إنجليزي'}
            </span>
          )}
        </div>
      </td>
      <td>
        <div className={styles.countCell}>
          <button
            type="button"
            className={styles.tableMetricBtn}
            disabled={count === 0}
            onClick={() => onOpenProducts(category.name)}
          >
            <span className={styles.num}>{formatNumber(count)}</span>
            <span>{productCountLabel(count, english)}</span>
            {count > 0 ? <ExternalLink size={12} aria-hidden="true" /> : null}
          </button>
          <div className={styles.shareTrack} aria-hidden="true">
            <div className={styles.shareFill} style={{ width: `${sharePct}%` }} />
          </div>
        </div>
      </td>
      <td>
        {count > 0 ? (
          <span className={`${styles.pill} ${styles.pillSuccess}`}>
            {english ? 'Populated' : 'يحتوي منتجات'}
          </span>
        ) : (
          <span className={`${styles.pill} ${styles.pillWarning}`}>
            {english ? 'Empty' : 'فارغ'}
          </span>
        )}
      </td>
      <td>
        <div className={styles.rowActions}>
          <button
            type="button"
            className={`${styles.secondaryBtn} ${styles.smallBtn}`}
            onClick={() => onEdit(category)}
          >
            <Pencil size={13} aria-hidden="true" />
            <span>{english ? 'Rename' : 'تعديل'}</span>
          </button>
          <button
            type="button"
            className={styles.dangerOutlineBtn}
            onClick={() => onDelete(category)}
          >
            <Trash2 size={13} aria-hidden="true" />
            <span>{english ? 'Delete' : 'حذف'}</span>
          </button>
        </div>
      </td>
    </tr>
  );
}

/**
 * Variant A — «جدول الترتيب المباشر» (Direct-Order Ledger Table).
 * Single full-width sortable table with inline drag handles, keyboard up/down
 * arrows, catalog-share bar, and a fixed «غير مصنف» footer row.
 */
export default function CategoryVariantA({
  categories,
  uncategorizedCount,
  totalProductsCount,
  english,
  busyReorder,
  onReorder,
  onEdit,
  onDelete,
  onOpenProducts,
}) {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('all');

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
  );

  const populatedCount = useMemo(
    () => categories.filter((item) => Number(item.products_count) > 0).length,
    [categories],
  );
  const emptyCount = categories.length - populatedCount;

  const query = search.trim().toLocaleLowerCase(english ? 'en' : 'ar');
  const filtered = useMemo(() => categories.filter((item) => {
    if (filter === 'populated' && Number(item.products_count) === 0) return false;
    if (filter === 'empty' && Number(item.products_count) > 0) return false;
    if (!query) return true;
    const haystack = `${item.name} ${item.name_en ?? ''}`.toLocaleLowerCase(english ? 'en' : 'ar');
    return haystack.includes(query);
  }), [categories, filter, query, english]);

  const canReorder = filter === 'all' && query === '';
  const ids = useMemo(() => filtered.map((item) => item.id), [filtered]);

  function handleDragEnd({ active, over }) {
    if (!canReorder || busyReorder || !over || active.id === over.id) return;
    const from = categories.findIndex((item) => item.id === active.id);
    const to = categories.findIndex((item) => item.id === over.id);
    if (from < 0 || to < 0) return;
    const next = moveItemByOffset(categories, from, to - from);
    onReorder(next.map((item) => item.id));
  }

  function handleStepMove(index, delta) {
    if (!canReorder || busyReorder) return;
    const next = moveItemByOffset(categories, index, delta);
    if (next === categories) return;
    onReorder(next.map((item) => item.id));
  }

  return (
    <section className={styles.panel} aria-labelledby="cat-table-heading" data-testid="category-variant-a">
      <div className={styles.panelHead}>
        <div className={styles.panelHeadText}>
          <div className={styles.panelTitleRow}>
            <h2 id="cat-table-heading" className={styles.panelTitle}>
              {english
                ? `Catalog Categories (${formatNumber(categories.length)})`
                : `تصنيفات الكتالوج (${formatNumber(categories.length)})`}
            </h2>
            <span className={`${styles.pill} ${styles.pillGold}`}>
              {english ? 'Storefront display order' : 'ترتيب الظهور في المتجر'}
            </span>
          </div>
          <p className={styles.panelHint}>
            {canReorder
              ? (english
                  ? 'Drag a row or use the up/down arrows to change the storefront order.'
                  : 'اسحب أي صف أو استخدم أسهم الأعلى والأسفل لتغيير ترتيب الظهور في المتجر.')
              : (english
                  ? 'Reordering pauses while searching or filtering; switch back to All to reorder.'
                  : 'يتوقف تغيير الترتيب أثناء البحث أو التصفية؛ ارجع إلى «الكل» لإعادة الترتيب.')}
          </p>
        </div>

        <div className={styles.toolbarControls}>
          <div className={styles.searchWrap}>
            <Search size={15} className={styles.searchIcon} aria-hidden="true" />
            <input
              type="search"
              name="category_search"
              dir="auto"
              autoComplete="off"
              className={styles.searchInput}
              aria-label={english ? 'Search categories' : 'ابحث في التصنيفات'}
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          </div>

          <div className={styles.filterChips} role="group" aria-label={english ? 'Filter categories' : 'تصفية التصنيفات'}>
            <button
              type="button"
              className={`${styles.chip} ${filter === 'all' ? styles.chipActive : ''}`}
              aria-pressed={filter === 'all'}
              onClick={() => setFilter('all')}
            >
              <span>{english ? 'All' : 'الكل'}</span>
              <span className={styles.chipCount}>{formatNumber(categories.length)}</span>
            </button>
            <button
              type="button"
              className={`${styles.chip} ${filter === 'populated' ? styles.chipActive : ''}`}
              aria-pressed={filter === 'populated'}
              onClick={() => setFilter('populated')}
            >
              <span>{english ? 'With products' : 'بها منتجات'}</span>
              <span className={styles.chipCount}>{formatNumber(populatedCount)}</span>
            </button>
            <button
              type="button"
              className={`${styles.chip} ${filter === 'empty' ? styles.chipActive : ''}`}
              aria-pressed={filter === 'empty'}
              onClick={() => setFilter('empty')}
            >
              <span>{english ? 'Empty' : 'فارغة'}</span>
              <span className={styles.chipCount}>{formatNumber(emptyCount)}</span>
            </button>
          </div>
        </div>
      </div>

      <div className={styles.tableWrap}>
        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
          <SortableContext items={ids} strategy={verticalListSortingStrategy}>
            <table className={styles.dataTable} data-testid="categories-ledger-table">
              <thead>
                <tr>
                  <th>{english ? 'Order' : 'الترتيب'}</th>
                  <th>{english ? 'Category' : 'التصنيف'}</th>
                  <th>{english ? 'Products' : 'عدد المنتجات'}</th>
                  <th>{english ? 'State' : 'الحالة'}</th>
                  <th>{english ? 'Actions' : 'الإجراءات'}</th>
                </tr>
              </thead>
              <tbody>
                {filtered.length > 0 ? filtered.map((category, index) => (
                  <SortableCategoryRow
                    key={category.id}
                    category={category}
                    index={index}
                    total={filtered.length}
                    totalProducts={totalProductsCount}
                    canReorder={canReorder}
                    busyReorder={busyReorder}
                    english={english}
                    onMove={handleStepMove}
                    onEdit={onEdit}
                    onDelete={onDelete}
                    onOpenProducts={onOpenProducts}
                  />
                )) : (
                  <tr>
                    <td colSpan={5} className={styles.stateBox}>
                      {english
                        ? 'No categories match the current search or filter.'
                        : 'لا توجد تصنيفات تطابق البحث أو التصفية الحالية.'}
                    </td>
                  </tr>
                )}
              </tbody>
              <tfoot>
                <tr data-testid="uncategorized-fixed-row">
                  <td>
                    <span className={styles.lockedNote}>
                      <Lock size={14} aria-hidden="true" />
                      <span>{english ? 'Fixed' : 'ثابت'}</span>
                    </span>
                  </td>
                  <td>
                    <div className={styles.nameStack}>
                      <span className={styles.categoryPrimaryName}>
                        {english ? 'Uncategorized' : 'غير مصنف'}
                      </span>
                      <span className={styles.categorySecondaryName}>
                        {english
                          ? 'Products without an assigned category'
                          : 'المنتجات التي لم يُحدّد لها تصنيف بعد'}
                      </span>
                    </div>
                  </td>
                  <td>
                    <button
                      type="button"
                      className={styles.tableMetricBtn}
                      disabled={uncategorizedCount === 0}
                      onClick={() => onOpenProducts(UNCATEGORIZED_FILTER_KEY)}
                    >
                      <span className={styles.num}>{formatNumber(uncategorizedCount)}</span>
                      <span>{productCountLabel(uncategorizedCount, english)}</span>
                      {uncategorizedCount > 0 ? <ExternalLink size={12} aria-hidden="true" /> : null}
                    </button>
                  </td>
                  <td>
                    <span className={`${styles.pill} ${styles.pillNeutral}`}>
                      {english ? 'System bucket' : 'تصنيف افتراضي'}
                    </span>
                  </td>
                  <td>
                    <span className={styles.lockedNote}>
                      {english
                        ? 'Cannot be renamed, deleted, or reordered'
                        : 'لا يمكن تعديله أو حذفه أو تغيير ترتيبه'}
                    </span>
                  </td>
                </tr>
              </tfoot>
            </table>
          </SortableContext>
        </DndContext>
      </div>
    </section>
  );
}
