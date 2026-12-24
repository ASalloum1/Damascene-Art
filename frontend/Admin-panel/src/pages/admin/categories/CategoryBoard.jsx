import { useContext, useMemo, useRef, useState } from 'react';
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
import { displayCategoryName } from '../../../../../shared/displayCategoryName.mjs';
import { focusFirstInvalid } from '../../../../../shared/focusFirstInvalid.mjs';
import { hasDraft } from '../../../../../shared/staff-orders/useDraftNavigation.js';
import { UnsavedChangesContext, useUnsavedChanges } from '../../../../../shared/unsavedChanges.js';
import VisibilitySwitch from '../../../../../shared/VisibilitySwitch.jsx';
import { formatNumber } from '../../../utils/formatters.js';
import { CategoryStatusField } from './CategoryDialogs.jsx';
import {
  REORDER_RESULT,
  UNCATEGORIZED_FILTER_KEY,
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

function CategoryCardTile({
  category, index, english, pendingActive, onToggleVisibility, onSaveInline, onDelete, onOpenProducts,
}) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(category.name ?? '');
  const [nameEn, setNameEn] = useState(category.name_en ?? '');
  const [active, setActive] = useState(category.is_active);
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const form = useRef(null);
  const toggling = pendingActive !== undefined;
  const edited = name !== (category.name ?? '') || nameEn !== (category.name_en ?? '');
  const { requestClose } = useUnsavedChanges(edited, () => setEditing(false));

  const primaryName = displayCategoryName(category, english);
  const secondaryName = english
    ? (category.name_en ? category.name : null)
    : (category.name_en || null);
  const count = Number(category.products_count || 0);

  function startEdit() {
    setName(category.name ?? '');
    setNameEn(category.name_en ?? '');
    setActive(category.is_active);
    setErrors({});
    setEditing(true);
  }

  async function saveEdit(event) {
    event.preventDefault();
    const trimmed = name.trim();
    if (trimmed.length < 2) {
      setErrors({ name: english ? 'Enter at least 2 characters.' : 'أدخل حرفين على الأقل.' });
      focusFirstInvalid(form);
      return;
    }
    setSaving(true);
    setErrors({});
    try {
      await onSaveInline(category.id, { name: trimmed, name_en: nameEn.trim() || null, is_active: active });
      setEditing(false);
    } catch (error) {
      const fieldErrors = extractCategoryFieldErrors(error, english);
      setErrors(
        Object.keys(fieldErrors).length > 0
          ? fieldErrors
          : { name: english ? 'Could not update category.' : 'تعذّر تعديل التصنيف.' },
      );
      focusFirstInvalid(form);
    } finally {
      setSaving(false);
    }
  }

  return (
    <article className={styles.categoryCard} data-testid={`category-card-${category.id}`}>
      {editing ? (
        <form ref={form} className={styles.inlineEditForm} data-edited={edited} onSubmit={saveEdit} noValidate>
          <div className={styles.field}>
            <label className={styles.fieldLabel} htmlFor={`card-ar-${category.id}`}>
              {english ? 'Arabic Name' : 'الاسم بالعربية'}
            </label>
            <input
              id={`card-ar-${category.id}`}
              name="card_name"
              type="text"
              dir="auto"
              placeholder=" "
              autoComplete="off"
              maxLength={100}
              className={styles.input}
              value={name}
              disabled={saving}
              aria-invalid={Boolean(errors.name)}
              aria-describedby={errors.name ? `card-ar-${category.id}-error` : undefined}
              onChange={(event) => {
                setName(event.target.value);
                setErrors({});
              }}
            />
            {errors.name ? <span id={`card-ar-${category.id}-error`} role="alert" className={styles.fieldError}>{errors.name}</span> : null}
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
              aria-invalid={Boolean(errors.name_en)}
              aria-describedby={errors.name_en ? `card-en-${category.id}-error` : undefined}
              onChange={(event) => {
                setNameEn(event.target.value);
                setErrors((current) => ({ ...current, name_en: null }));
              }}
            />
            {errors.name_en ? <span id={`card-en-${category.id}-error`} role="alert" className={styles.fieldError}>{errors.name_en}</span> : null}
          </div>
          <CategoryStatusField english={english} checked={active} onChange={setActive} busy={saving} />
          <div className={styles.inlineRowActions}>
            <button type="submit" className={`${styles.primaryBtn} ${styles.smallBtn}`} disabled={saving}>
              <Check size={13} aria-hidden="true" />
              <span>{saving ? (english ? 'Saving…' : 'جارٍ الحفظ…') : (english ? 'Save' : 'حفظ')}</span>
            </button>
            <button
              type="button"
              className={`${styles.secondaryBtn} ${styles.smallBtn}`}
              disabled={saving}
              onClick={requestClose}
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
            <div className={styles.rowActions}>
              <VisibilitySwitch
                iconOnly
                english={english}
                name={english ? `Show ${primaryName} in the store` : `ظهور ${primaryName} في المتجر`}
                checked={pendingActive ?? category.is_active}
                busy={toggling}
                onChange={() => onToggleVisibility(category)}
              />
              <span className={styles.rankBadge}>#{formatNumber(index + 1)}</span>
            </div>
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
                disabled={toggling}
                onClick={startEdit}
              >
                <Pencil size={13} aria-hidden="true" />
                <span>{english ? 'Edit' : 'تعديل'}</span>
              </button>
              <button
                type="button"
                className={styles.dangerOutlineBtn}
                disabled={toggling}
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

function matchingCategories(categories, search, locale) {
  const query = search.trim().toLocaleLowerCase(locale);
  if (!query) return categories;
  return categories.filter((item) => `${item.name} ${item.name_en ?? ''}`.toLocaleLowerCase(locale).includes(query));
}

export default function CategoryBoard({
  categories,
  uncategorizedCount,
  english,
  busyReorder,
  onReorder,
  onSaveInline,
  pendingVisibility,
  onToggleVisibility,
  onDelete,
  onOpenProducts,
}) {
  const [search, setSearch] = useState('');
  const [reorderMode, setReorderMode] = useState(false);
  const [draftOrder, setDraftOrder] = useState([]);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
  );

  const locale = english ? 'en' : 'ar';
  const filtered = useMemo(() => matchingCategories(categories, search, locale), [categories, search, locale]);
  const grid = useRef(null);
  const guard = useContext(UnsavedChangesContext);

  // A search that hides a card closes it, with the name typed in it.
  async function changeSearch(text) {
    const kept = new Set(matchingCategories(categories, text, locale).map((item) => item.id));
    const closing = filtered.some((item, index) => !kept.has(item.id) && hasDraft(grid.current.children[index]));
    if (closing && !await guard.confirmDiscard()) return;
    setSearch(text);
  }

  async function enterReorderMode() {
    if (hasDraft(grid.current) && !await guard.confirmDiscard()) return;
    setDraftOrder(categories);
    setReorderMode(true);
  }

  function cancelReorderMode() {
    setReorderMode(false);
    setDraftOrder([]);
  }

  async function saveReorderMode() {
    // A failed save keeps the draft so it can be saved again; a saved or stale (reloaded) order ends reorder mode.
    if (await onReorder(draftOrder.map((item) => item.id)) === REORDER_RESULT.failed) return;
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
    <div className={styles.board} data-testid="category-board">
      <section
        className={styles.panel}
        aria-label={reorderMode ? (english ? 'Reorder Categories' : 'وضع إعادة الترتيب') : undefined}
        aria-labelledby={reorderMode ? undefined : 'cards-grid-heading'}
      >
        {reorderMode ? (
          <>
            <div className={styles.reorderBanner}>
              <span className={styles.reorderBannerText}>
                {english
                  ? 'Drag items or use up/down arrows, then press "Save Order" to apply.'
                  : 'اسحب التصنيفات أو استخدم الأسهم لتعديل الترتيب، ثم اضغط «حفظ الترتيب» لاعتماده دفعة واحدة.'}
              </span>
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
                    ? 'Edit the name and status on each card or open its products in the catalog.'
                    : 'عدّل الاسم والحالة داخل البطاقة أو افتح منتجات التصنيف في الكتالوج.'}
                </p>
              </div>
              <div className={styles.toolbarControls}>
                <div className={styles.searchWrap}>
                  <Search size={15} className={styles.searchIcon} aria-hidden="true" />
                  <input
                    type="search"
                    name="cards_category_search"
                    dir="auto"
                    placeholder=" "
                    autoComplete="off"
                    className={styles.searchInput}
                    aria-label={english ? 'Search categories' : 'ابحث في التصنيفات'}
                    value={search}
                    onChange={(event) => changeSearch(event.target.value)}
                  />
                </div>
                <button
                  type="button"
                  className={styles.secondaryBtn}
                  disabled={categories.length < 2}
                  onClick={enterReorderMode}
                >
                  <ArrowUpDown size={15} aria-hidden="true" />
                  <span>{english ? 'Reorder Categories' : 'وضع إعادة الترتيب'}</span>
                </button>
              </div>
            </div>

            {filtered.length > 0 ? (
              <div ref={grid} className={styles.cardGrid}>
                {filtered.map((category) => {
                  const realIndex = categories.findIndex((item) => item.id === category.id);
                  return (
                    <CategoryCardTile
                      key={category.id}
                      category={category}
                      pendingActive={pendingVisibility[category.id]}
                      onToggleVisibility={onToggleVisibility}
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
                {english ? 'No categories match the search.' : 'لا توجد تصنيفات تطابق البحث.'}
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
