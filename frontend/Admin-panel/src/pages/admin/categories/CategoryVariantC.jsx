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
  ArrowUpDown,
  Check,
  ExternalLink,
  GripVertical,
  Lock,
  Pencil,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { formatNumber } from '../../../utils/formatters.js';
import {
  UNCATEGORIZED_FILTER_KEY,
  displayCategoryName,
  extractCategoryFieldErrors,
  moveItemByOffset,
  productCountLabel,
} from './categoryHelpers.js';
import styles from '../CategoriesManagement.module.css';

function SortableBatchRow({ category, index, total, english, onMove }) {
  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: category.id });

  const primaryName = displayCategoryName(category, english);
  const count = Number(category.products_count || 0);

  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={styles.reorderRow}
      data-dragging={isDragging || undefined}
      data-testid={`reorder-row-${category.id}`}
    >
      <div className={styles.reorderRowMain}>
        <button
          type="button"
          ref={setActivatorNodeRef}
          className={styles.dragHandle}
          aria-label={english ? `Drag ${primaryName}` : `اسحب ${primaryName}`}
          {...attributes}
          {...listeners}
        >
          <GripVertical size={16} aria-hidden="true" />
        </button>
        <span className={styles.rankBadge}>#{formatNumber(index + 1)}</span>
        <div className={styles.nameStack}>
          <span className={styles.categoryPrimaryName}><bdi>{primaryName}</bdi></span>
          {category.name_en ? (
            <span className={styles.categorySecondaryName}><bdi dir="ltr">{category.name_en}</bdi></span>
          ) : null}
        </div>
      </div>

      <div className={styles.rowActions}>
        <span className={`${styles.pill} ${count > 0 ? styles.pillNeutral : styles.pillWarning}`}>
          {productCountLabel(count, english)}
        </span>
        <button
          type="button"
          className={styles.iconStepBtn}
          disabled={index === 0}
          aria-label={english ? `Move ${primaryName} up` : `تحريك ${primaryName} للأعلى`}
          onClick={() => onMove(index, -1)}
        >
          <ArrowUp size={14} aria-hidden="true" />
        </button>
        <button
          type="button"
          className={styles.iconStepBtn}
          disabled={index === total - 1}
          aria-label={english ? `Move ${primaryName} down` : `تحريك ${primaryName} للأسفل`}
          onClick={() => onMove(index, 1)}
        >
          <ArrowDown size={14} aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}

function CategoryCardTile({ category, index, english, onSaveInline, onDelete, onOpenProducts }) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(category.name ?? '');
  const [nameEn, setNameEn] = useState(category.name_en ?? '');
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);

  const primaryName = displayCategoryName(category, english);
  const secondaryName = english
    ? (category.name_en ? category.name : null)
    : (category.name_en || null);
  const count = Number(category.products_count || 0);

  function startEdit() {
    setName(category.name ?? '');
    setNameEn(category.name_en ?? '');
    setErrors({});
    setEditing(true);
  }

  async function saveEdit(event) {
    event.preventDefault();
    const trimmed = name.trim();
    if (trimmed.length < 2) {
      setErrors({ name: english ? 'Enter at least 2 characters.' : 'أدخل حرفين على الأقل.' });
      return;
    }
    setSaving(true);
    setErrors({});
    try {
      await onSaveInline(category.id, { name: trimmed, name_en: nameEn.trim() || null });
      setEditing(false);
    } catch (error) {
      const fieldErrors = extractCategoryFieldErrors(error, english);
      setErrors(
        Object.keys(fieldErrors).length > 0
          ? fieldErrors
          : { name: english ? 'Could not rename category.' : 'تعذّر تعديل الاسم.' },
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <article className={styles.categoryCard} data-testid={`category-card-${category.id}`}>
      {editing ? (
        <form className={styles.inlineEditForm} onSubmit={saveEdit} noValidate>
          <div className={styles.field}>
            <label className={styles.fieldLabel} htmlFor={`card-ar-${category.id}`}>
              {english ? 'Arabic Name' : 'الاسم بالعربية'}
            </label>
            <input
              id={`card-ar-${category.id}`}
              name="card_name"
              type="text"
              dir="auto"
              autoComplete="off"
              maxLength={100}
              className={styles.input}
              value={name}
              disabled={saving}
              aria-invalid={Boolean(errors.name)}
              onChange={(event) => {
                setName(event.target.value);
                setErrors({});
              }}
            />
            {errors.name ? <span role="alert" className={styles.fieldError}>{errors.name}</span> : null}
          </div>
          <div className={styles.field}>
            <label className={styles.fieldLabel} htmlFor={`card-en-${category.id}`}>
              {english ? 'English Name (optional)' : 'الاسم بالإنجليزية (اختياري)'}
            </label>
            <input
              id={`card-en-${category.id}`}
              name="card_name_en"
              type="text"
              dir="ltr"
              lang="en"
              autoComplete="off"
              maxLength={100}
              className={styles.input}
              value={nameEn}
              disabled={saving}
              onChange={(event) => setNameEn(event.target.value)}
            />
          </div>
          <div className={styles.inlineRowActions}>
            <button type="submit" className={`${styles.primaryBtn} ${styles.smallBtn}`} disabled={saving}>
              <Check size={13} aria-hidden="true" />
              <span>{saving ? (english ? 'Saving…' : 'جارٍ الحفظ…') : (english ? 'Save' : 'حفظ')}</span>
            </button>
            <button
              type="button"
              className={`${styles.secondaryBtn} ${styles.smallBtn}`}
              disabled={saving}
              onClick={() => setEditing(false)}
            >
              <X size={13} aria-hidden="true" />
              <span>{english ? 'Cancel' : 'إلغاء'}</span>
            </button>
          </div>
        </form>
      ) : (
        <>
          <div className={styles.cardTop}>
            <div className={styles.nameStack}>
              <span className={styles.categoryPrimaryName}><bdi>{primaryName}</bdi></span>
              <span className={styles.categorySecondaryName}>
                {secondaryName
                  ? <bdi dir={english ? 'rtl' : 'ltr'}>{secondaryName}</bdi>
                  : (english ? 'No English name' : 'بدون اسم إنجليزي')}
              </span>
            </div>
            <span className={styles.rankBadge}>#{formatNumber(index + 1)}</span>
          </div>

          <div className={styles.cardFoot}>
            <button
              type="button"
              className={styles.tableMetricBtn}
              disabled={count === 0}
              onClick={() => onOpenProducts(category.name)}
            >
              <span className={`${styles.pill} ${count > 0 ? styles.pillSuccess : styles.pillWarning}`}>
                {productCountLabel(count, english)}
              </span>
              {count > 0 ? <ExternalLink size={12} aria-hidden="true" /> : null}
            </button>

            <div className={styles.rowActions}>
              <button
                type="button"
                className={`${styles.secondaryBtn} ${styles.smallBtn}`}
                onClick={startEdit}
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
          </div>
        </>
      )}
    </article>
  );
}

/**
 * Variant C — «ترتيب العرض والبطاقات» (Storefront Order Preview & Card Grid + Explicit Reorder Mode).
 * Separates browsing/inline-renaming cards from a dedicated batch reorder rail so
 * admins see the exact storefront strip sequence and never trigger accidental drags.
 */
export default function CategoryVariantC({
  categories,
  uncategorizedCount,
  english,
  busyReorder,
  onReorder,
  onSaveInline,
  onDelete,
  onOpenProducts,
}) {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('all');
  const [reorderMode, setReorderMode] = useState(false);
  const [draftOrder, setDraftOrder] = useState([]);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
  );

  const displayOrder = reorderMode ? draftOrder : categories;

  const query = search.trim().toLocaleLowerCase(english ? 'en' : 'ar');
  const filtered = useMemo(() => categories.filter((item) => {
    if (filter === 'populated' && Number(item.products_count) === 0) return false;
    if (filter === 'empty' && Number(item.products_count) > 0) return false;
    if (!query) return true;
    return `${item.name} ${item.name_en ?? ''}`.toLocaleLowerCase(english ? 'en' : 'ar').includes(query);
  }), [categories, filter, query, english]);

  function enterReorderMode() {
    setDraftOrder(categories);
    setReorderMode(true);
  }

  function cancelReorderMode() {
    setReorderMode(false);
    setDraftOrder([]);
  }

  async function saveReorderMode() {
    await onReorder(draftOrder.map((item) => item.id));
    setReorderMode(false);
    setDraftOrder([]);
  }

  function handleDraftDragEnd({ active, over }) {
    if (!over || active.id === over.id) return;
    setDraftOrder((current) => {
      const from = current.findIndex((item) => item.id === active.id);
      const to = current.findIndex((item) => item.id === over.id);
      if (from < 0 || to < 0) return current;
      return moveItemByOffset(current, from, to - from);
    });
  }

  function handleDraftMove(index, delta) {
    setDraftOrder((current) => moveItemByOffset(current, index, delta));
  }

  const orderChanged = reorderMode
    && draftOrder.some((item, idx) => categories[idx]?.id !== item.id);

  return (
    <div className={styles.splitMain} data-testid="category-variant-c">
      <section className={styles.panel} aria-labelledby="storefront-order-heading">
        <div className={styles.panelHead}>
          <div className={styles.panelHeadText}>
            <div className={styles.panelTitleRow}>
              <h2 id="storefront-order-heading" className={styles.panelTitle}>
                {english ? 'Storefront Category Bar Order' : 'ترتيب ظهور التصنيفات في المتجر الإلكتروني'}
              </h2>
              <span className={`${styles.pill} ${styles.pillGold}`}>
                {formatNumber(displayOrder.length)} {english ? 'items' : 'تصنيفات'}
              </span>
            </div>
            <p className={styles.panelHint}>
              {english
                ? 'Customers browse categories in this exact sequence.'
                : 'هذا هو التسلسل الذي يظهر به شريط التصنيفات للزبون في المتجر.'}
            </p>
          </div>

          {!reorderMode ? (
            <button
              type="button"
              className={styles.secondaryBtn}
              disabled={categories.length < 2}
              onClick={enterReorderMode}
            >
              <ArrowUpDown size={15} aria-hidden="true" />
              <span>{english ? 'Reorder Categories' : 'وضع إعادة الترتيب'}</span>
            </button>
          ) : (
            <div className={styles.rowActions}>
              <button
                type="button"
                className={styles.secondaryBtn}
                disabled={busyReorder}
                onClick={cancelReorderMode}
              >
                {english ? 'Cancel' : 'إلغاء'}
              </button>
              <button
                type="button"
                className={styles.primaryBtn}
                disabled={busyReorder || !orderChanged}
                onClick={saveReorderMode}
              >
                <Check size={15} aria-hidden="true" />
                <span>{busyReorder ? (english ? 'Saving…' : 'جارٍ الحفظ…') : (english ? 'Save Order' : 'حفظ الترتيب')}</span>
              </button>
            </div>
          )}
        </div>

        <div className={styles.storefrontStripBody} aria-label={english ? 'Storefront preview order' : 'معاينة ترتيب المتجر'}>
          {displayOrder.map((category, index) => (
            <span key={category.id} className={styles.storefrontPill}>
              <span className={styles.storefrontPillRank}>{formatNumber(index + 1)}</span>
              <bdi>{displayCategoryName(category, english)}</bdi>
            </span>
          ))}
        </div>
      </section>

      <section className={styles.panel} aria-labelledby="cards-grid-heading">
        {reorderMode ? (
          <>
            <div className={styles.reorderBanner}>
              <span className={styles.reorderBannerText}>
                {english
                  ? 'Drag items or use up/down arrows, then press "Save Order" to apply.'
                  : 'اسحب التصنيفات أو استخدم الأسهم لتعديل الترتيب، ثم اضغط «حفظ الترتيب» لاعتماده دفعة واحدة.'}
              </span>
            </div>
            <div className={styles.reorderRail}>
              <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDraftDragEnd}>
                <SortableContext items={draftOrder.map((item) => item.id)} strategy={verticalListSortingStrategy}>
                  {draftOrder.map((category, index) => (
                    <SortableBatchRow
                      key={category.id}
                      category={category}
                      index={index}
                      total={draftOrder.length}
                      english={english}
                      onMove={handleDraftMove}
                    />
                  ))}
                </SortableContext>
              </DndContext>
            </div>
          </>
        ) : (
          <>
            <div className={styles.panelHead}>
              <div className={styles.panelHeadText}>
                <h2 id="cards-grid-heading" className={styles.panelTitle}>
                  {english ? 'Manage Categories' : 'إدارة التصنيفات'}
                </h2>
                <p className={styles.panelHint}>
                  {english
                    ? 'Edit names directly inside each card or open its products in the catalog.'
                    : 'عدّل الاسم مباشرة داخل البطاقة أو افتح منتجات التصنيف في الكتالوج.'}
                </p>
              </div>
              <div className={styles.toolbarControls}>
                <div className={styles.searchWrap}>
                  <Search size={15} className={styles.searchIcon} aria-hidden="true" />
                  <input
                    type="search"
                    name="cards_category_search"
                    dir="auto"
                    autoComplete="off"
                    className={styles.searchInput}
                    aria-label={english ? 'Search categories' : 'ابحث في التصنيفات'}
                    value={search}
                    onChange={(event) => setSearch(event.target.value)}
                  />
                </div>
                <div className={styles.filterChips}>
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
                  </button>
                  <button
                    type="button"
                    className={`${styles.chip} ${filter === 'empty' ? styles.chipActive : ''}`}
                    aria-pressed={filter === 'empty'}
                    onClick={() => setFilter('empty')}
                  >
                    <span>{english ? 'Empty' : 'فارغة'}</span>
                  </button>
                </div>
              </div>
            </div>

            {filtered.length > 0 ? (
              <div className={styles.cardGrid}>
                {filtered.map((category) => {
                  const realIndex = categories.findIndex((item) => item.id === category.id);
                  return (
                    <CategoryCardTile
                      key={`${category.id}-${category.updated_at ?? ''}`}
                      category={category}
                      index={realIndex}
                      english={english}
                      onSaveInline={onSaveInline}
                      onDelete={onDelete}
                      onOpenProducts={onOpenProducts}
                    />
                  );
                })}
              </div>
            ) : (
              <div className={styles.stateBox}>
                {english ? 'No categories match the current search or filter.' : 'لا توجد تصنيفات تطابق البحث أو التصفية.'}
              </div>
            )}
          </>
        )}

        <div className={styles.uncategorizedStrip} data-testid="uncategorized-fixed-row">
          <div className={styles.rowActions}>
            <Lock size={15} aria-hidden="true" />
            <div className={styles.nameStack}>
              <span className={styles.categoryPrimaryName}>
                {english ? 'Uncategorized' : 'غير مصنف'}
              </span>
              <span className={styles.categorySecondaryName}>
                {english
                  ? 'Fixed bucket; cannot be renamed, deleted, or reordered'
                  : 'تصنيف ثابت؛ لا يمكن تعديله أو حذفه أو تغيير ترتيبه'}
              </span>
            </div>
          </div>

          <button
            type="button"
            className={styles.tableMetricBtn}
            disabled={uncategorizedCount === 0}
            onClick={() => onOpenProducts(UNCATEGORIZED_FILTER_KEY)}
          >
            <span className={`${styles.pill} ${styles.pillNeutral}`}>
              {productCountLabel(uncategorizedCount, english)}
            </span>
            {uncategorizedCount > 0 ? <ExternalLink size={12} aria-hidden="true" /> : null}
          </button>
        </div>
      </section>
    </div>
  );
}
