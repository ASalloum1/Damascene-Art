import { useCallback, useEffect, useRef, useState } from 'react';
import { apiErrorMessage } from '../../../../shared/apiErrorMessages.mjs';
import { useAuthPreferences } from '../../../../shared/authPreferencesContext.js';
import { displayCategoryName } from '../../../../shared/displayCategoryName.mjs';
import { focusWasLost } from '../../../../shared/focusWasLost.js';
import LoadFailure from '../../../../shared/LoadFailure.jsx';
import PageHead from '../../../../shared/staffShell/PageHead.jsx';
import { useToast } from '../../components/ui/Toast.jsx';
import {
  createAdminCategory,
  deleteAdminCategory,
  fetchAdminCategories,
  reorderAdminCategories,
  updateAdminCategory,
} from '../../api/adminApi.js';
import CategoryBoard from './categories/CategoryBoard.jsx';
import { CategoryForm, DeleteCategoryQuestion, HideCategoryQuestion } from './categories/CategoryDialogs.jsx';
import { REORDER_RESULT, deletedText, extractCategoryFieldErrors, visibilityText } from './categories/categoryHelpers.js';

const failed = (name, error, extra) => console.error(`CategoriesManagementPage.${name} failed`, { ...extra, status: error?.status, message: error?.message });

export default function CategoriesManagementPage({ onNavigate }) {
  const lang = useAuthPreferences().preferences.language;
  const english = lang === 'en';
  const tx = (ar, en) => (english ? en : ar);
  const { showToast } = useToast();

  const [list, setList] = useState(null);
  const [loadError, setLoadError] = useState(null);
  const [reloadTick, setReloadTick] = useState(0);
  const [savingOrder, setSavingOrder] = useState(false);
  const [switching, setSwitching] = useState({});
  // null: no window; { category: null } adds one.
  const [form, setForm] = useState(null);
  const [toDelete, setToDelete] = useState(null);
  const [toHide, setToHide] = useState(null);

  const reload = useCallback(() => setReloadTick((value) => value + 1), []);

  useEffect(() => {
    const controller = new AbortController();
    fetchAdminCategories({ signal: controller.signal })
      .then((result) => {
        setList(result);
        setLoadError(null);
      })
      .catch((error) => {
        if (controller.signal.aborted) return;
        failed('load', error);
        setLoadError(error);
      });
    return () => controller.abort();
  }, [reloadTick]);

  // A deleted category takes the focus with it: the one that stands in its place gets it.
  const besides = useRef(null);
  useEffect(() => {
    if (besides.current === null) return;
    const next = besides.current;
    besides.current = null;
    if (focusWasLost()) document.querySelector(`[data-testid="category-row-${next}"] [aria-haspopup="menu"]`)?.focus();
  }, [list]);

  async function update(category, payload) {
    const { category: saved } = await updateAdminCategory(category.id, payload);
    setList((current) => ({ ...current, categories: current.categories.map((item) => (item.id === saved.id ? saved : item)) }));
    // What changed for customers is said with its number; a new name alone is only saved.
    showToast({
      type: 'success',
      message: saved.is_active === category.is_active
        ? tx(`تم تحديث التصنيف «${saved.name}».`, `Category "${displayCategoryName(saved, true)}" was updated.`)
        : visibilityText(saved, english),
    });
    reload();
  }

  async function save(category, payload) {
    if (category) await update(category, payload);
    else {
      const { category: added } = await createAdminCategory(payload);
      showToast({ type: 'success', message: tx(`أُضيف التصنيف «${added.name}».`, `Category "${displayCategoryName(added, true)}" was added.`) });
      reload();
    }
    setForm(null);
  }

  async function toggle(category) {
    const { id, name, is_active: active } = category;
    if (switching[id] !== undefined) return;
    // Several switches can be saving at once, each with its own wait.
    setSwitching((current) => ({ ...current, [id]: !active }));
    try {
      await update(category, { name, is_active: !active });
    } catch (error) {
      failed('toggle', error, { id });
      showToast({ type: 'error', message: `${tx('تعذّر تحديث ظهور التصنيف.', 'Could not update category visibility.')} ${apiErrorMessage(error, { lang })}` });
    } finally {
      setSwitching(({ [id]: _done, ...rest }) => rest);
    }
  }

  async function saveOrder(ids) {
    setSavingOrder(true);
    try {
      setList(await reorderAdminCategories(ids));
      showToast({ type: 'success', message: tx('تم حفظ ترتيب ظهور التصنيفات في المتجر.', 'Category storefront order was saved.') });
      return REORDER_RESULT.saved;
    } catch (error) {
      failed('saveOrder', error);
      // A stale list changes nothing on the server: read the categories again and leave the order as it is there.
      const stale = extractCategoryFieldErrors(error, english).category_ids;
      showToast({ type: 'error', message: stale ?? `${tx('تعذّر حفظ ترتيب التصنيفات.', 'Could not save category order.')} ${apiErrorMessage(error, { lang })}` });
      if (stale) reload();
      return stale ? REORDER_RESULT.stale : REORDER_RESULT.failed;
    } finally {
      setSavingOrder(false);
    }
  }

  async function remove(category, target) {
    const result = await deleteAdminCategory(category.id, { target_category_id: target?.id ?? null });
    setToDelete(null);
    const at = list.categories.findIndex((item) => item.id === category.id);
    besides.current = (list.categories[at + 1] ?? list.categories[at - 1])?.id ?? null;
    showToast({ type: 'success', message: deletedText(category, Number(result?.moved_products_count ?? 0), target, Boolean(result?.products_stay_hidden), english) });
    reload();
  }

  return (
    <div dir={english ? 'ltr' : 'rtl'} lang={lang}>
      <PageHead />
      {loadError ? <LoadFailure compact={Boolean(list)} title={tx('تعذّر تحميل التصنيفات', 'Could not load categories')} cause={apiErrorMessage(loadError, { lang })} onRetry={reload} /> : null}
      {loadError && !list ? null : (
        <CategoryBoard
          list={list} english={english} savingOrder={savingOrder} switching={switching}
          onAdd={() => setForm({ category: null })} onEdit={(category) => setForm({ category })} onDelete={setToDelete}
          onToggle={(category) => (category.is_active ? setToHide(category) : toggle(category))} onReorder={saveOrder}
          onOpenProducts={(category) => onNavigate?.('products', { tab: 'catalog', category })}
        />
      )}

      {form ? <CategoryForm category={form.category} english={english} onClose={() => setForm(null)} onSave={save} /> : null}
      {toHide ? (
        <HideCategoryQuestion
          category={toHide} english={english} hiding={switching[toHide.id] !== undefined}
          onClose={() => setToHide(null)} onConfirm={() => toggle(toHide).then(() => setToHide(null))}
        />
      ) : null}
      {toDelete ? (
        <DeleteCategoryQuestion
          category={toDelete} others={list.categories.filter((item) => item.id !== toDelete.id)} english={english}
          onClose={() => setToDelete(null)} onConfirm={remove}
        />
      ) : null}
    </div>
  );
}
