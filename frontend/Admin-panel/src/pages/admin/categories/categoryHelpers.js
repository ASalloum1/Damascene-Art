import { formatNumber } from '../../../utils/formatters.js';

export const UNCATEGORIZED_FILTER_KEY = '__uncategorized__';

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

export function productCountLabel(count, english) {
  const numeric = Number(count || 0);
  const formatted = formatNumber(numeric);
  if (english) {
    return numeric === 1 ? `${formatted} product` : `${formatted} products`;
  }
  if (numeric === 0) return 'لا توجد منتجات';
  if (numeric === 1) return 'منتج واحد';
  if (numeric === 2) return 'منتجان';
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

export function extractCategoryFieldErrors(error, english) {
  const rawErrors = error?.status === 422 ? error.body?.errors : null;
  if (!rawErrors || typeof rawErrors !== 'object') return {};
  const mapped = {};
  if (rawErrors.name) {
    const raw = Array.isArray(rawErrors.name) ? rawErrors.name.join(' ') : String(rawErrors.name);
    if (/taken|unique/i.test(raw)) {
      mapped.name = english ? 'A category with this name already exists.' : 'يوجد تصنيف بهذا الاسم مسبقاً.';
    } else if (/min|at least/i.test(raw)) {
      mapped.name = english ? 'Enter at least 2 characters.' : 'أدخل حرفين على الأقل.';
    } else {
      mapped.name = english ? 'Enter a valid Arabic category name.' : 'أدخل اسم تصنيف صحيحاً.';
    }
  }
  if (rawErrors.name_en) {
    mapped.name_en = /taken|unique/i.test(String(rawErrors.name_en))
      ? (english ? 'A category with this English name already exists.' : 'يوجد تصنيف بهذا الاسم الإنجليزي مسبقاً.')
      : (english ? 'English name must be at most 100 characters.' : 'الاسم بالإنجليزية يجب ألا يتجاوز 100 حرف.');
  }
  if (rawErrors.target_category_id) {
    mapped.target_category_id = english ? 'Choose another category or Uncategorized.' : 'اختر تصنيفاً آخر أو «غير مصنف».';
  }
  return mapped;
}
