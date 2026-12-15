import { useId, useMemo, useRef, useState } from 'react';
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
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import { formatCurrency, formatNumber } from '../../../utils/formatters.js';
import {
  UNCATEGORIZED_FILTER_KEY,
  displayCategoryName,
  extractCategoryFieldErrors,
  moveItemByOffset,
  productCountLabel,
} from './categoryHelpers.js';
import styles from '../CategoriesManagement.module.css';

function SortableMasterRow({
  category,
  index,
  total,
  selected,
  canReorder,
  busyReorder,
  english,
  onSelect,
  onMove,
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

  const primaryName = displayCategoryName(category, english);
  const secondaryName = english
    ? (category.name_en ? category.name : null)
    : (category.name_en || null);
  const count = Number(category.products_count || 0);

  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={`${styles.masterRow} ${selected ? styles.masterRowSelected : ''}`}
      data-dragging={isDragging || undefined}
      data-testid={`master-category-${category.id}`}
    >
      <button
        type="button"
        ref={setActivatorNodeRef}
        className={styles.dragHandle}
        disabled={!canReorder || busyReorder}
        aria-label={english ? `Drag to reorder ${primaryName}` : `اسحب لتغيير ترتيب ${primaryName}`}
        {...attributes}
        {...listeners}
      >
        <GripVertical size={16} aria-hidden="true" />
      </button>

      <span className={styles.rankBadge}>{formatNumber(index + 1)}</span>

      <button
        type="button"
        className={styles.masterRowBtn}
        aria-current={selected ? 'true' : undefined}
        onClick={() => onSelect(category.id)}
      >
        <div className={styles.nameStack}>
          <span className={styles.categoryPrimaryName}><bdi>{primaryName}</bdi></span>
          {secondaryName ? (
            <span className={styles.categorySecondaryName}>
              <bdi dir={english ? 'rtl' : 'ltr'}>{secondaryName}</bdi>
            </span>
          ) : null}
        </div>
        <span className={`${styles.pill} ${count > 0 ? styles.pillSuccess : styles.pillWarning}`}>
          {productCountLabel(count, english)}
        </span>
      </button>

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
  );
}

function InspectorEditor({
  mode,
  category,
  index,
  total,
  english,
  busyReorder,
  onSave,
  onCancelCreate,
  onMove,
  onDelete,
  onOpenProducts,
}) {
  const arId = useId();
  const enId = useId();
  const arInputRef = useRef(null);
  const isCreate = mode === 'create';

  const [name, setName] = useState(() => (isCreate ? '' : (category?.name ?? '')));
  const [nameEn, setNameEn] = useState(() => (isCreate ? '' : (category?.name_en ?? '')));
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);

  const dirty = isCreate
    ? Boolean(name.trim() || nameEn.trim())
    : name.trim() !== (category?.name ?? '') || nameEn.trim() !== (category?.name_en ?? '');

  async function handleSubmit(event) {
    event.preventDefault();
    const trimmed = name.trim();
    if (trimmed.length < 2) {
      setErrors({ name: english ? 'Enter at least 2 characters.' : 'أدخل حرفين على الأقل.' });
      arInputRef.current?.focus();
      return;
    }
    setSaving(true);
    setErrors({});
    try {
      await onSave(
        isCreate ? null : category.id,
        { name: trimmed, name_en: nameEn.trim() || null },
      );
    } catch (error) {
      const fieldErrors = extractCategoryFieldErrors(error, english);
      setErrors(
        Object.keys(fieldErrors).length > 0
          ? fieldErrors
          : { form: english ? 'Could not save changes.' : 'تعذّر حفظ التعديلات.' },
      );
    } finally {
      setSaving(false);
    }
  }

  const count = Number(category?.products_count || 0);
  const previewProducts = category?.preview_products ?? [];

  return (
    <aside className={styles.panel} aria-labelledby="inspector-heading" data-testid="category-inspector">
      <div className={styles.panelHead}>
        <div className={styles.panelHeadText}>
          <h2 id="inspector-heading" className={styles.panelTitle}>
            {isCreate
              ? (english ? 'New Category' : 'إضافة تصنيف جديد')
              : <bdi>{displayCategoryName(category, english)}</bdi>}
          </h2>
          <p className={styles.panelHint}>
            {isCreate
              ? (english ? 'Adds to the end of the storefront order.' : 'يُضاف في نهاية ترتيب الظهور في المتجر.')
              : (english
                  ? `Position ${formatNumber(index + 1)} of ${formatNumber(total)} in storefront order`
                  : `المرتبة ${formatNumber(index + 1)} من ${formatNumber(total)} في ترتيب المتجر`)}
          </p>
        </div>
        {!isCreate ? (
          <span className={`${styles.pill} ${count > 0 ? styles.pillSuccess : styles.pillWarning}`}>
            {productCountLabel(count, english)}
          </span>
        ) : null}
      </div>

      <div className={styles.inspectorBody}>
        <form className={styles.inlineEditForm} onSubmit={handleSubmit} noValidate>
          <div className={styles.field}>
            <label htmlFor={arId} className={styles.fieldLabel}>
              {english ? 'Arabic Name (required)' : 'الاسم بالعربية (مطلوب)'}
            </label>
            <input
              ref={arInputRef}
              id={arId}
              name="inspector_name"
              type="text"
              dir="auto"
              autoComplete="off"
              required
              maxLength={100}
              className={styles.input}
              value={name}
              disabled={saving}
              aria-invalid={Boolean(errors.name)}
              onChange={(event) => {
                setName(event.target.value);
                setErrors((current) => ({ ...current, name: null, form: null }));
              }}
            />
            {errors.name ? <span role="alert" className={styles.fieldError}>{errors.name}</span> : null}
          </div>

          <div className={styles.field}>
            <label htmlFor={enId} className={styles.fieldLabel}>
              {english ? 'English Name (optional)' : 'الاسم بالإنجليزية (اختياري)'}
            </label>
            <input
              id={enId}
              name="inspector_name_en"
              type="text"
              dir="ltr"
              lang="en"
              autoComplete="off"
              maxLength={100}
              className={styles.input}
              value={nameEn}
              disabled={saving}
              aria-invalid={Boolean(errors.name_en)}
              onChange={(event) => {
                setNameEn(event.target.value);
                setErrors((current) => ({ ...current, name_en: null, form: null }));
              }}
            />
            <p className={styles.fieldHint}>
              {english
                ? 'Leave empty to display the Arabic name in English mode.'
                : 'إن بقي فارغاً يظهر الاسم العربي في الواجهة الإنجليزية.'}
            </p>
            {errors.name_en ? <span role="alert" className={styles.fieldError}>{errors.name_en}</span> : null}
          </div>

          {errors.form ? <span role="alert" className={styles.fieldError}>{errors.form}</span> : null}

          <div className={styles.inlineRowActions}>
            <button
              type="submit"
              className={styles.primaryBtn}
              disabled={saving || !dirty}
            >
              {saving
                ? (english ? 'Saving…' : 'جارٍ الحفظ…')
                : isCreate
                  ? (english ? 'Create Category' : 'إنشاء التصنيف')
                  : (english ? 'Save Changes' : 'حفظ التعديلات')}
            </button>
            {isCreate ? (
              <button
                type="button"
                className={styles.secondaryBtn}
                disabled={saving}
                onClick={onCancelCreate}
              >
                {english ? 'Cancel' : 'إلغاء'}
              </button>
            ) : null}
          </div>
        </form>

        {!isCreate && category ? (
          <>
            <div className={styles.inspectorSection}>
              <h3 className={styles.inspectorSectionTitle}>
                <span>{english ? 'Storefront Order' : 'ترتيب الظهور في المتجر'}</span>
                <span className={styles.rankBadge}>#{formatNumber(index + 1)}</span>
              </h3>
              <div className={styles.inlineRowActions}>
                <button
                  type="button"
                  className={`${styles.secondaryBtn} ${styles.smallBtn}`}
                  disabled={busyReorder || index === 0}
                  onClick={() => onMove(index, -1)}
                >
                  <ArrowUp size={13} aria-hidden="true" />
                  <span>{english ? 'Move Up' : 'تحريك للأعلى'}</span>
                </button>
                <button
                  type="button"
                  className={`${styles.secondaryBtn} ${styles.smallBtn}`}
                  disabled={busyReorder || index === total - 1}
                  onClick={() => onMove(index, 1)}
                >
                  <ArrowDown size={13} aria-hidden="true" />
                  <span>{english ? 'Move Down' : 'تحريك للأسفل'}</span>
                </button>
              </div>
            </div>

            <div className={styles.inspectorSection}>
              <h3 className={styles.inspectorSectionTitle}>
                <span>{english ? 'Products in this Category' : 'المنتجات في هذا التصنيف'}</span>
                {count > 0 ? (
                  <button
                    type="button"
                    className={`${styles.secondaryBtn} ${styles.smallBtn}`}
                    onClick={() => onOpenProducts(category.name)}
                  >
                    <span>{english ? 'View in Catalog' : 'عرض في الكتالوج'}</span>
                    <ExternalLink size={12} aria-hidden="true" />
                  </button>
                ) : null}
              </h3>

              {previewProducts.length > 0 ? (
                <div className={styles.previewProductList}>
                  {previewProducts.map((item) => (
                    <div key={item.id} className={styles.previewProductRow}>
                      <span className={styles.previewProductName}>
                        <bdi>{english && item.name_en ? item.name_en : item.name}</bdi>
                      </span>
                      <span className={`${styles.previewProductPrice} ${styles.num}`}>
                        {formatCurrency(item.price)}
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className={styles.fieldHint}>
                  {english
                    ? 'No products are assigned to this category yet.'
                    : 'لا توجد منتجات مرتبطة بهذا التصنيف حالياً.'}
                </p>
              )}
            </div>

            <div className={styles.inspectorSection}>
              <div className={styles.dangerZone}>
                <div className={styles.dangerZoneCopy}>
                  <strong>{english ? 'Delete Category' : 'حذف هذا التصنيف'}</strong>
                  <span>
                    {count > 0
                      ? (english
                          ? `You will choose where to move its ${formatNumber(count)} product(s).`
                          : `ستختار وجهة نقل ${productCountLabel(count, false)} قبل إتمام الحذف.`)
                      : (english
                          ? 'Empty category; deleting removes it cleanly.'
                          : 'تصنيف فارغ؛ يمكن حذفه مباشرة دون التأثير على أي منتج.')}
                  </span>
                </div>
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
        ) : null}
      </div>
    </aside>
  );
}

/**
 * Variant B — «لوحة القائمة والمعاينة» (Split Master-Detail Workbench).
 * Ordered list on the start column; inline create/rename inspector, real product
 * preview, order controls, and safe delete trigger on the sticky end rail.
 */
export default function CategoryVariantB({
  categories,
  uncategorizedCount,
  uncategorizedPreview,
  english,
  busyReorder,
  createIntentTick,
  onReorder,
  onSaveInline,
  onDelete,
  onOpenProducts,
}) {
  const [search, setSearch] = useState('');
  const [selection, setSelection] = useState(() => (categories[0] ? { kind: 'category', id: categories[0].id } : { kind: 'uncategorized' }));
  const [handledCreateTick, setHandledCreateTick] = useState(createIntentTick);

  if (createIntentTick !== handledCreateTick) {
    setHandledCreateTick(createIntentTick);
    setSelection({ kind: 'create' });
  }

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
  );

  const query = search.trim().toLocaleLowerCase(english ? 'en' : 'ar');
  const filtered = useMemo(() => {
    if (!query) return categories;
    return categories.filter((item) => `${item.name} ${item.name_en ?? ''}`.toLocaleLowerCase(english ? 'en' : 'ar').includes(query));
  }, [categories, query, english]);

  const canReorder = query === '';
  const ids = useMemo(() => filtered.map((item) => item.id), [filtered]);

  const activeCategory = selection.kind === 'category'
    ? (categories.find((item) => item.id === selection.id) ?? categories[0] ?? null)
    : null;
  const activeIndex = activeCategory ? categories.findIndex((item) => item.id === activeCategory.id) : -1;

  function handleDragEnd({ active, over }) {
    if (!canReorder || busyReorder || !over || active.id === over.id) return;
    const from = categories.findIndex((item) => item.id === active.id);
    const to = categories.findIndex((item) => item.id === over.id);
    if (from < 0 || to < 0) return;
    const next = moveItemByOffset(categories, from, to - from);
    onReorder(next.map((item) => item.id));
  }

  function handleMove(index, delta) {
    if (busyReorder) return;
    const next = moveItemByOffset(categories, index, delta);
    if (next === categories) return;
    onReorder(next.map((item) => item.id));
  }

  async function handleSave(categoryId, payload) {
    const saved = await onSaveInline(categoryId, payload);
    if (saved?.id) {
      setSelection({ kind: 'category', id: saved.id });
    }
  }

  return (
    <div className={styles.splitGrid} data-testid="category-variant-b">
      <div className={styles.splitMain}>
        <section className={styles.panel} aria-labelledby="master-list-heading">
          <div className={styles.panelHead}>
            <div className={styles.panelHeadText}>
              <div className={styles.panelTitleRow}>
                <h2 id="master-list-heading" className={styles.panelTitle}>
                  {english
                    ? `Categories (${formatNumber(categories.length)})`
                    : `قائمة التصنيفات (${formatNumber(categories.length)})`}
                </h2>
              </div>
              <p className={styles.panelHint}>
                {english
                  ? 'Select any category to edit its name and inspect its products on the side.'
                  : 'اختر أي تصنيف لتعديله ومعاينة منتجاته في اللوحة الجانبية مباشرة.'}
              </p>
            </div>
            <div className={styles.toolbarControls}>
              <div className={styles.searchWrap}>
                <Search size={15} className={styles.searchIcon} aria-hidden="true" />
                <input
                  type="search"
                  name="master_category_search"
                  dir="auto"
                  autoComplete="off"
                  className={styles.searchInput}
                  aria-label={english ? 'Search categories' : 'ابحث في التصنيفات'}
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                />
              </div>
              <button
                type="button"
                className={`${styles.secondaryBtn} ${styles.smallBtn}`}
                onClick={() => setSelection({ kind: 'create' })}
              >
                <Plus size={14} aria-hidden="true" />
                <span>{english ? 'New' : 'جديد'}</span>
              </button>
            </div>
          </div>

          <div className={styles.masterList}>
            <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
              <SortableContext items={ids} strategy={verticalListSortingStrategy}>
                {filtered.length > 0 ? filtered.map((category, index) => (
                  <SortableMasterRow
                    key={category.id}
                    category={category}
                    index={index}
                    total={filtered.length}
                    selected={selection.kind === 'category' && activeCategory?.id === category.id}
                    canReorder={canReorder}
                    busyReorder={busyReorder}
                    english={english}
                    onSelect={(id) => setSelection({ kind: 'category', id })}
                    onMove={handleMove}
                  />
                )) : (
                  <div className={styles.stateBox}>
                    {english ? 'No matching categories.' : 'لا توجد تصنيفات مطابقة.'}
                  </div>
                )}
              </SortableContext>
            </DndContext>

            <div
              className={`${styles.masterRow} ${styles.masterUncategorized} ${selection.kind === 'uncategorized' ? styles.masterRowSelected : ''}`}
              data-testid="uncategorized-fixed-row"
            >
              <span className={styles.dragHandle} aria-hidden="true">
                <Lock size={15} />
              </span>
              <button
                type="button"
                className={styles.masterRowBtn}
                aria-current={selection.kind === 'uncategorized' ? 'true' : undefined}
                onClick={() => setSelection({ kind: 'uncategorized' })}
              >
                <div className={styles.nameStack}>
                  <span className={styles.categoryPrimaryName}>
                    {english ? 'Uncategorized' : 'غير مصنف'}
                  </span>
                  <span className={styles.categorySecondaryName}>
                    {english ? 'Fixed system bucket' : 'تصنيف ثابت لا يُحذف ولا يُرتّب'}
                  </span>
                </div>
                <span className={`${styles.pill} ${styles.pillNeutral}`}>
                  {productCountLabel(uncategorizedCount, english)}
                </span>
              </button>
            </div>
          </div>
        </section>
      </div>

      <div className={styles.splitRail}>
        {selection.kind === 'create' ? (
          <InspectorEditor
            key="inspector-create"
            mode="create"
            category={null}
            index={-1}
            total={categories.length}
            english={english}
            busyReorder={busyReorder}
            onSave={handleSave}
            onCancelCreate={() => setSelection(categories[0] ? { kind: 'category', id: categories[0].id } : { kind: 'uncategorized' })}
            onMove={handleMove}
            onDelete={onDelete}
            onOpenProducts={onOpenProducts}
          />
        ) : selection.kind === 'uncategorized' || !activeCategory ? (
          <aside className={styles.panel} aria-labelledby="uncat-inspector-heading" data-testid="category-inspector">
            <div className={styles.panelHead}>
              <div className={styles.panelHeadText}>
                <h2 id="uncat-inspector-heading" className={styles.panelTitle}>
                  {english ? 'Uncategorized' : 'غير مصنف'}
                </h2>
                <p className={styles.panelHint}>
                  {english
                    ? 'Fixed system bucket for products without an assigned category.'
                    : 'مجموعة ثابتة للمنتجات التي لم يُحدّد لها تصنيف بعد.'}
                </p>
              </div>
              <span className={`${styles.pill} ${styles.pillNeutral}`}>
                {productCountLabel(uncategorizedCount, english)}
              </span>
            </div>
            <div className={styles.inspectorBody}>
              <p className={styles.fieldHint}>
                {english
                  ? 'Uncategorized cannot be renamed, deleted, or reordered. Products moved out of a deleted category default here unless you pick another destination.'
                  : 'لا يمكن تعديل اسم «غير مصنف» أو حذفه أو تغيير ترتيبه. تُنقل إليه المنتجات افتراضياً عند حذف تصنيفها ما لم تختر تصنيفاً بديلاً.'}
              </p>

              <div className={styles.inspectorSection}>
                <h3 className={styles.inspectorSectionTitle}>
                  <span>{english ? 'Uncategorized Products' : 'منتجات غير مصنّفة حالياً'}</span>
                  {uncategorizedCount > 0 ? (
                    <button
                      type="button"
                      className={`${styles.secondaryBtn} ${styles.smallBtn}`}
                      onClick={() => onOpenProducts(UNCATEGORIZED_FILTER_KEY)}
                    >
                      <span>{english ? 'View in Catalog' : 'عرض في الكتالوج'}</span>
                      <ExternalLink size={12} aria-hidden="true" />
                    </button>
                  ) : null}
                </h3>
                {uncategorizedPreview.length > 0 ? (
                  <div className={styles.previewProductList}>
                    {uncategorizedPreview.map((item) => (
                      <div key={item.id} className={styles.previewProductRow}>
                        <span className={styles.previewProductName}>
                          <bdi>{english && item.name_en ? item.name_en : item.name}</bdi>
                        </span>
                        <span className={`${styles.previewProductPrice} ${styles.num}`}>
                          {formatCurrency(item.price)}
                        </span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className={styles.fieldHint}>
                    {english ? 'All products are categorized.' : 'جميع المنتجات مصنّفة حالياً.'}
                  </p>
                )}
              </div>
            </div>
          </aside>
        ) : (
          <InspectorEditor
            key={`inspector-${activeCategory.id}-${activeCategory.updated_at ?? ''}`}
            mode="edit"
            category={activeCategory}
            index={activeIndex}
            total={categories.length}
            english={english}
            busyReorder={busyReorder}
            onSave={handleSave}
            onCancelCreate={() => {}}
            onMove={handleMove}
            onDelete={onDelete}
            onOpenProducts={onOpenProducts}
          />
        )}
      </div>
    </div>
  );
}
