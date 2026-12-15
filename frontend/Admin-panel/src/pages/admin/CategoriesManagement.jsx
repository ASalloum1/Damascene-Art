import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ExternalLink,
  FolderTree,
  Plus,
  RotateCcw,
} from 'lucide-react';
import { useAuthPreferences } from '../../../../shared/authPreferencesContext.js';
import { resolveEffectiveTheme } from '../../../../shared/dailyWorkbenchHelpers.mjs';
import { useToast } from '../../components/ui/Toast.jsx';
import {
  createAdminCategory,
  deleteAdminCategory,
  describeApiError,
  fetchAdminCategories,
  reorderAdminCategories,
  updateAdminCategory,
} from '../../api/adminApi.js';
import { CategoryFormDialog, DeleteCategoryDialog } from './categories/CategoryDialogs.jsx';
import CategoryVariantA from './categories/CategoryVariantA.jsx';
import CategoryVariantB from './categories/CategoryVariantB.jsx';
import CategoryVariantC from './categories/CategoryVariantC.jsx';
import {
  MANAGEMENT_VARIANTS,
  PICKER_VARIANTS,
  displayCategoryName,
  normalizePickerVariant,
  normalizeVariant,
} from './categories/categoryHelpers.js';
import styles from './CategoriesManagement.module.css';

function usePrefersDark() {
  const [prefersDark, setPrefersDark] = useState(() => (
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(prefers-color-scheme: dark)').matches
      : false
  ));

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return undefined;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = (event) => setPrefersDark(event.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  return prefersDark;
}

export default function CategoriesManagementPage({
  onNavigate,
  navigationOptions = {},
  onFilterChange,
}) {
  const { preferences } = useAuthPreferences();
  const english = preferences.language === 'en';
  const prefersDark = usePrefersDark();
  const effectiveTheme = resolveEffectiveTheme(preferences.theme, prefersDark);
  const { showToast } = useToast();

  const variant = normalizeVariant(navigationOptions.variant);
  const pickerVariant = normalizePickerVariant(navigationOptions.picker);

  const [state, setState] = useState({
    data: null,
    loading: true,
    error: null,
  });
  const [reloadTick, setReloadTick] = useState(0);
  const [busyReorder, setBusyReorder] = useState(false);

  const [formDialog, setFormDialog] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [createIntentTick, setCreateIntentTick] = useState(0);

  const reload = useCallback(() => {
    setReloadTick((value) => value + 1);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    fetchAdminCategories({ signal: controller.signal })
      .then((result) => {
        if (controller.signal.aborted) return;
        setState({ data: result, loading: false, error: null });
      })
      .catch((loadError) => {
        if (controller.signal.aborted) return;
        console.error('CategoriesManagementPage: failed to load categories', {
          status: loadError?.status,
          message: loadError?.message,
        });
        setState((prev) => ({
          data: prev.data,
          loading: false,
          error: loadError,
        }));
      });
    return () => controller.abort();
  }, [reloadTick]);

  const categories = useMemo(() => state.data?.categories ?? [], [state.data]);
  const uncategorizedCount = Number(state.data?.uncategorized_count ?? 0);
  const uncategorizedPreview = useMemo(() => state.data?.uncategorized_preview_products ?? [], [state.data]);
  const totalProductsCount = Number(state.data?.total_products_count ?? 0);

  const selectVariant = useCallback((nextVariant) => {
    onFilterChange?.({ variant: nextVariant, picker: pickerVariant });
  }, [onFilterChange, pickerVariant]);

  const selectPicker = useCallback((nextPicker) => {
    onFilterChange?.({ variant, picker: nextPicker });
  }, [onFilterChange, variant]);

  const openProductsForCategory = useCallback((categoryName) => {
    onNavigate?.('products', {
      tab: 'catalog',
      category: categoryName,
      picker: pickerVariant,
    });
  }, [onNavigate, pickerVariant]);

  const handleCreateOrUpdate = useCallback(async (categoryId, payload) => {
    if (categoryId) {
      const result = await updateAdminCategory(categoryId, payload);
      showToast({
        type: 'success',
        message: english
          ? `Category "${displayCategoryName(result?.category, true)}" was updated.`
          : `تم تحديث التصنيف «${result?.category?.name ?? payload.name}».`,
      });
      reload();
      return result?.category ?? null;
    }

    const result = await createAdminCategory(payload);
    showToast({
      type: 'success',
      message: english
        ? `Category "${displayCategoryName(result?.category, true)}" was added.`
        : `أُضيف التصنيف «${result?.category?.name ?? payload.name}».`,
    });
    reload();
    return result?.category ?? null;
  }, [english, reload, showToast]);

  const handleDialogSubmit = useCallback(async (payload) => {
    const id = formDialog?.mode === 'edit' ? formDialog.category?.id : null;
    await handleCreateOrUpdate(id, payload);
    setFormDialog(null);
  }, [formDialog, handleCreateOrUpdate]);

  const handleReorder = useCallback(async (orderedIds) => {
    setBusyReorder(true);
    try {
      const updated = await reorderAdminCategories(orderedIds);
      setState({ data: updated, loading: false, error: null });
      showToast({
        type: 'success',
        message: english
          ? 'Category storefront order was saved.'
          : 'تم حفظ ترتيب ظهور التصنيفات في المتجر.',
      });
    } catch (error) {
      console.error('CategoriesManagementPage.handleReorder: reorder failed', {
        status: error?.status,
        message: error?.message,
      });
      showToast({
        type: 'error',
        message: describeApiError(error, english ? 'Could not save category order.' : 'تعذّر حفظ ترتيب التصنيفات.'),
      });
    } finally {
      setBusyReorder(false);
    }
  }, [english, showToast]);

  const handleConfirmDelete = useCallback(async (category, targetCategoryId) => {
    const result = await deleteAdminCategory(category.id, {
      target_category_id: targetCategoryId,
    });
    setDeleteTarget(null);
    const moved = Number(result?.moved_products_count || 0);
    const dest = targetCategoryId
      ? categories.find((item) => item.id === targetCategoryId)
      : null;
    const destLabel = dest
      ? displayCategoryName(dest, english)
      : (english ? 'Uncategorized' : 'غير مصنف');

    showToast({
      type: 'success',
      message: moved > 0
        ? (english
            ? `Category deleted and ${moved} product(s) moved to ${destLabel}.`
            : `حُذف التصنيف ونُقل ${moved} من المنتجات إلى «${destLabel}».`)
        : (english
            ? `Category "${displayCategoryName(category, true)}" was deleted.`
            : `حُذف التصنيف «${category.name}».`),
    });
    reload();
  }, [categories, english, reload, showToast]);

  const handleHeaderAdd = () => {
    if (variant === 'B') {
      setCreateIntentTick((value) => value + 1);
      return;
    }
    setFormDialog({ mode: 'create', category: null });
  };

  const otherCategoriesForDelete = useMemo(() => (
    deleteTarget ? categories.filter((item) => item.id !== deleteTarget.id) : []
  ), [categories, deleteTarget]);

  return (
    <div
      className={styles.page}
      data-theme={effectiveTheme}
      dir={english ? 'ltr' : 'rtl'}
      lang={english ? 'en' : 'ar'}
    >
      {/* Development-only prototype switcher bar (#278) */}
      <nav
        className={styles.switcherBar}
        aria-label={english ? 'Prototype design variants' : 'تبديل تصاميم النموذج الأولي'}
        data-prototype-switcher="278"
      >
        <div className={styles.switcherGroup}>
          <span className={styles.switcherTag}>
            {english ? 'Prototype #278' : 'نموذج أولي #278'}
          </span>
          {MANAGEMENT_VARIANTS.map((item) => (
            <button
              key={item.id}
              type="button"
              className={`${styles.chip} ${variant === item.id ? styles.chipActive : ''}`}
              aria-pressed={variant === item.id}
              title={english ? item.hintEn : item.hintAr}
              onClick={() => selectVariant(item.id)}
            >
              <span>{item.id} · {english ? item.en : item.ar}</span>
            </button>
          ))}
        </div>

        <div className={styles.switcherGroup}>
          <span className={styles.switcherDivider} aria-hidden="true" />
          <span className={styles.fieldLabel}>
            {english ? 'Product form picker:' : 'اختيار التصنيف بالنموذج:'}
          </span>
          {PICKER_VARIANTS.map((item) => (
            <button
              key={item.id}
              type="button"
              className={`${styles.chip} ${pickerVariant === item.id ? styles.chipActive : ''}`}
              aria-pressed={pickerVariant === item.id}
              onClick={() => selectPicker(item.id)}
            >
              <span>{item.id} · {english ? item.en : item.ar}</span>
            </button>
          ))}
          <button
            type="button"
            className={`${styles.secondaryBtn} ${styles.smallBtn}`}
            onClick={() => onNavigate?.('products', { tab: 'catalog', picker: pickerVariant })}
          >
            <span>{english ? 'Open Product Form' : 'معاينة في نموذج المنتج'}</span>
            <ExternalLink size={12} aria-hidden="true" />
          </button>
        </div>
      </nav>

      {/* Approved full-width navy header pinned to DailyWorkbench.module.css */}
      <header className={styles.pageHeader}>
        <div className={styles.pageHeadingGroup}>
          <div className={styles.headerGlyph} aria-hidden="true">
            <FolderTree size={28} />
          </div>
          <div>
            <h1 className={styles.pageTitle}>
              {english ? 'Category Management' : 'إدارة التصنيفات'}
            </h1>
            <p className={styles.pageSubtitle}>
              {english
                ? 'Organize catalog categories, manage product counts, and set storefront display order'
                : 'تنظيم تصنيفات الكتالوج ومتابعة عدد المنتجات وترتيب ظهورها في المتجر الإلكتروني'}
            </p>
          </div>
        </div>
        <div className={styles.headerActions}>
          <button
            type="button"
            className={styles.primaryBtn}
            data-testid="add-category-btn"
            onClick={handleHeaderAdd}
          >
            <Plus size={16} aria-hidden="true" />
            <span>{english ? 'Add Category' : 'إضافة تصنيف'}</span>
          </button>
        </div>
      </header>

      {state.error && !state.data ? (
        <section className={styles.panel} role="alert">
          <div className={styles.stateBox}>
            <AlertTriangle size={24} aria-hidden="true" />
            <strong>
              {english ? 'Could not load categories.' : 'تعذّر تحميل التصنيفات.'}
            </strong>
            <p className={styles.panelHint}>
              {describeApiError(state.error, english ? 'Please try again.' : 'أعد المحاولة بعد قليل.')}
            </p>
            <button type="button" className={styles.secondaryBtn} onClick={reload}>
              <RotateCcw size={14} aria-hidden="true" />
              <span>{english ? 'Retry' : 'إعادة المحاولة'}</span>
            </button>
          </div>
        </section>
      ) : state.loading && !state.data ? (
        <section className={styles.panel} aria-busy="true" aria-label={english ? 'Loading categories…' : 'جارٍ تحميل التصنيفات…'}>
          <div className={styles.skeletonList}>
            <div className={styles.skeletonRow} />
            <div className={styles.skeletonRow} />
            <div className={styles.skeletonRow} />
            <div className={styles.skeletonRow} />
          </div>
        </section>
      ) : variant === 'B' ? (
        <CategoryVariantB
          categories={categories}
          uncategorizedCount={uncategorizedCount}
          uncategorizedPreview={uncategorizedPreview}
          english={english}
          busyReorder={busyReorder}
          createIntentTick={createIntentTick}
          onReorder={handleReorder}
          onSaveInline={handleCreateOrUpdate}
          onDelete={(cat) => setDeleteTarget(cat)}
          onOpenProducts={openProductsForCategory}
        />
      ) : variant === 'C' ? (
        <CategoryVariantC
          categories={categories}
          uncategorizedCount={uncategorizedCount}
          english={english}
          busyReorder={busyReorder}
          onReorder={handleReorder}
          onSaveInline={handleCreateOrUpdate}
          onDelete={(cat) => setDeleteTarget(cat)}
          onOpenProducts={openProductsForCategory}
        />
      ) : (
        <CategoryVariantA
          categories={categories}
          uncategorizedCount={uncategorizedCount}
          totalProductsCount={totalProductsCount}
          english={english}
          busyReorder={busyReorder}
          onReorder={handleReorder}
          onEdit={(cat) => setFormDialog({ mode: 'edit', category: cat })}
          onDelete={(cat) => setDeleteTarget(cat)}
          onOpenProducts={openProductsForCategory}
        />
      )}

      {formDialog ? (
        <CategoryFormDialog
          key={formDialog.mode === 'edit' ? `edit-${formDialog.category?.id}` : 'create'}
          mode={formDialog.mode}
          category={formDialog.category}
          english={english}
          effectiveTheme={effectiveTheme}
          onClose={() => setFormDialog(null)}
          onSubmit={handleDialogSubmit}
        />
      ) : null}

      {deleteTarget ? (
        <DeleteCategoryDialog
          key={`delete-${deleteTarget.id}`}
          category={deleteTarget}
          otherCategories={otherCategoriesForDelete}
          english={english}
          effectiveTheme={effectiveTheme}
          onClose={() => setDeleteTarget(null)}
          onConfirm={handleConfirmDelete}
        />
      ) : null}
    </div>
  );
}
