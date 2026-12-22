import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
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
import { AddCategoryDialog, DeleteCategoryDialog } from './categories/CategoryDialogs.jsx';
import CategoryBoard from './categories/CategoryBoard.jsx';
import { REORDER_RESULT, displayCategoryName, extractCategoryFieldErrors } from './categories/categoryHelpers.js';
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

export default function CategoriesManagementPage({ onNavigate }) {
  const { preferences } = useAuthPreferences();
  const english = preferences.language === 'en';
  const prefersDark = usePrefersDark();
  const effectiveTheme = resolveEffectiveTheme(preferences.theme, prefersDark);
  const { showToast } = useToast();

  const [state, setState] = useState({
    data: null,
    loading: true,
    error: null,
  });
  const [reloadTick, setReloadTick] = useState(0);
  const [busyReorder, setBusyReorder] = useState(false);
  const [pendingVisibility, setPendingVisibility] = useState({});

  const [adding, setAdding] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);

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

  const openProductsForCategory = useCallback((categoryName) => {
    onNavigate?.('products', {
      tab: 'catalog',
      category: categoryName,
    });
  }, [onNavigate]);

  const handleUpdate = useCallback(async (categoryId, payload) => {
    const result = await updateAdminCategory(categoryId, payload);
    setState((prev) => ({
      ...prev,
      data: {
        ...prev.data,
        categories: prev.data.categories.map((item) => item.id === categoryId ? result.category : item),
      },
    }));
    showToast({
      type: 'success',
      message: english
        ? `Category "${displayCategoryName(result?.category, true)}" was updated.`
        : `تم تحديث التصنيف «${result?.category?.name ?? payload.name}».`,
    });
    reload();
  }, [english, reload, showToast]);

  async function handleToggleVisibility(category) {
    const { id, name, is_active: active } = category;
    if (pendingVisibility[id] !== undefined) return;

    // Keep pending switches independent even when search temporarily hides a card.
    setPendingVisibility((current) => ({ ...current, [id]: !active }));
    try {
      await handleUpdate(id, { name, is_active: !active });
    } catch (error) {
      console.error('CategoriesManagementPage.handleToggleVisibility: update failed', { id, status: error?.status });
      showToast({
        type: 'error',
        message: describeApiError(error, english ? 'Could not update category visibility.' : 'تعذّر تحديث ظهور التصنيف.'),
      });
    } finally {
      setPendingVisibility((current) => {
        const next = { ...current };
        delete next[id];
        return next;
      });
    }
  }

  const handleCreate = useCallback(async (payload) => {
    const result = await createAdminCategory(payload);
    showToast({
      type: 'success',
      message: english
        ? `Category "${displayCategoryName(result?.category, true)}" was added.`
        : `أُضيف التصنيف «${result?.category?.name ?? payload.name}».`,
    });
    reload();
    setAdding(false);
  }, [english, reload, showToast]);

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
      return REORDER_RESULT.saved;
    } catch (error) {
      console.error('CategoriesManagementPage.handleReorder: reorder failed', {
        status: error?.status,
        message: error?.message,
      });
      // A stale list changes nothing on the server: reload the categories and leave reorder mode.
      const staleOrder = extractCategoryFieldErrors(error, english).category_ids;
      showToast({
        type: 'error',
        message: staleOrder
          ?? describeApiError(error, english ? 'Could not save category order.' : 'تعذّر حفظ ترتيب التصنيفات.'),
      });
      if (staleOrder) reload();
      return staleOrder ? REORDER_RESULT.stale : REORDER_RESULT.failed;
    } finally {
      setBusyReorder(false);
    }
  }, [english, reload, showToast]);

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
            onClick={() => setAdding(true)}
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
              {describeApiError(state.error, english ? 'Please try again.' : 'أعد المحاولة بعد قليل.', preferences.language)}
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
      ) : (
        <CategoryBoard
          categories={categories}
          uncategorizedCount={uncategorizedCount}
          english={english}
          busyReorder={busyReorder}
          onReorder={handleReorder}
          onSaveInline={handleUpdate}
          pendingVisibility={pendingVisibility}
          onToggleVisibility={handleToggleVisibility}
          onDelete={setDeleteTarget}
          onOpenProducts={openProductsForCategory}
        />
      )}

      {adding ? (
        <AddCategoryDialog
          english={english}
          effectiveTheme={effectiveTheme}
          onClose={() => setAdding(false)}
          onSubmit={handleCreate}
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
