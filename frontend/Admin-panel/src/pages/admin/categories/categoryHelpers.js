import { formatNumber } from '../../../utils/formatters.js';

export const UNCATEGORIZED_FILTER_KEY = '__uncategorized__';

/**
 * What saving a new order did: `saved`; `stale`, the list was reloaded so the draft is gone;
 * `failed`, nothing changed and the draft can be saved again.
 */
export const REORDER_RESULT = { saved: 'saved', stale: 'stale', failed: 'failed' };

/**
 * Shows the category name in the active interface language with Arabic fallback (ADR 0038).
 */
export function displayCategoryName(category, english) {
  if (!category) return english ? 'Uncategorized' : 'غير مصنف';
  if (english && category.name_en && category.name_en.trim()) {
    return category.name_en.trim();
  }
  return category.name;
}

/**
 * After a preposition («يحتوي على …») Arabic takes the genitive dual «منتجين»;
 * a standalone count keeps «منتجان».
 */
export function productCountLabel(count, english, { afterPreposition = false } = {}) {
  const numeric = Number(count || 0);
  const formatted = formatNumber(numeric);
  if (english) {
    return numeric === 1 ? `${formatted} product` : `${formatted} products`;
  }
  if (numeric === 0) return 'لا توجد منتجات';
  if (numeric === 1) return 'منتج واحد';
  if (numeric === 2) return afterPreposition ? 'منتجين' : 'منتجان';
  if (numeric >= 3 && numeric <= 10) return `${formatted} منتجات`;
  return `${formatted} منتج`;
}

export function moveItemByOffset(items, index, delta) {
  const target = index + delta;
  if (target < 0 || target >= items.length) return items;
  const copy = [...items];
  const [moved] = copy.splice(index, 1);
  copy.splice(target, 0, moved);
  return copy;
}

/** The server's stable codes (`body.codes.<field>`); the English text is matched only when a code is missing. */
const CATEGORY_ERROR_CODES = {
  reserved: 'category_name_reserved',
  taken: 'category_name_taken',
  stale: 'category_order_stale',
};

function nameProblem(code, raw) {
  if (code === CATEGORY_ERROR_CODES.reserved || (!code && /reserved/i.test(raw))) return 'reserved';
  if (code === CATEGORY_ERROR_CODES.taken || (!code && /taken|unique/i.test(raw))) return 'taken';
  return null;
}

export function extractCategoryFieldErrors(error, english) {
  const rawErrors = error?.status === 422 ? error.body?.errors : null;
  if (!rawErrors || typeof rawErrors !== 'object') return {};
  const codes = error.body?.codes ?? {};
  const mapped = {};
  if (rawErrors.name) {
    const raw = Array.isArray(rawErrors.name) ? rawErrors.name.join(' ') : String(rawErrors.name);
    const problem = nameProblem(codes.name, raw);
    if (problem === 'reserved') {
      mapped.name = reservedNameMessage(english);
    } else if (problem === 'taken') {
      mapped.name = english ? 'A category with this name already exists.' : 'يوجد تصنيف بهذا الاسم مسبقاً.';
    } else if (/min|at least/i.test(raw)) {
      mapped.name = english ? 'Enter at least 2 characters.' : 'أدخل حرفين على الأقل.';
    } else {
      mapped.name = english ? 'Enter a valid Arabic category name.' : 'أدخل اسم تصنيف صحيحاً.';
    }
  }
  if (rawErrors.name_en) {
    const problem = nameProblem(codes.name_en, String(rawErrors.name_en));
    if (problem === 'reserved') {
      mapped.name_en = reservedNameMessage(english);
    } else {
      mapped.name_en = problem === 'taken'
        ? (english ? 'A category with this English name already exists.' : 'يوجد تصنيف بهذا الاسم الإنجليزي مسبقاً.')
        : (english ? 'English name must be at most 100 characters.' : 'الاسم بالإنجليزية يجب ألا يتجاوز 100 حرف.');
    }
  }
  // The server sends a reorder error only for a stale order (CATEGORY_ERROR_CODES.stale).
  if (codes.category_ids === CATEGORY_ERROR_CODES.stale || rawErrors.category_ids) {
    mapped.category_ids = english
      ? 'The categories changed since the page opened. They were reloaded; reorder them again.'
      : 'تغيّرت التصنيفات منذ فتح الصفحة. أعدنا تحميلها، فرتّبها من جديد.';
  }
  if (rawErrors.target_category_id) {
    mapped.target_category_id = english ? 'Choose another category or Uncategorized.' : 'اختر تصنيفاً آخر أو «غير مصنف».';
  }
  return mapped;
}

function reservedNameMessage(english) {
  return english
    ? 'Uncategorized is reserved for products without a category. Choose another name.'
    : 'الاسم «غير مصنف» محجوز للمنتجات بلا تصنيف. اختر اسماً آخر.';
}
