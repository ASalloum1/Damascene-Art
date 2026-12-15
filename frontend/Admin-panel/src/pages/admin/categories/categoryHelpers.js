import { formatNumber } from '../../../utils/formatters.js';

export const MANAGEMENT_VARIANTS = [
  {
    id: 'A',
    ar: 'جدول الترتيب المباشر',
    en: 'Direct-Order Table',
    hintAr: 'جدول كامل مع سحب وإفلات مباشر ونوافذ منبثقة للإضافة والتعديل والحذف',
    hintEn: 'Full-width sortable table with direct drag-and-drop and dialogs',
  },
  {
    id: 'B',
    ar: 'لوحة القائمة والمعاينة',
    en: 'Split List & Inspector',
    hintAr: 'قائمة مرتّبة بجانب لوحة معاينة وتعديل فوري دون نوافذ منبثقة',
    hintEn: 'Ordered master list beside a sticky inline editor and product preview',
  },
  {
    id: 'C',
    ar: 'ترتيب العرض والبطاقات',
    en: 'Storefront Order & Cards',
    hintAr: 'معاينة شريط المتجر مع بطاقات وتبديل صريح لوضع إعادة الترتيب',
    hintEn: 'Storefront order preview, inline card grid, and explicit batch reorder mode',
  },
];

export const PICKER_VARIANTS = [
  {
    id: '1',
    ar: 'قائمة منسدلة قياسية',
    en: 'Standard Select',
  },
  {
    id: '2',
    ar: 'قائمة قابلة للبحث',
    en: 'Searchable Combobox',
  },
];

export const UNCATEGORIZED_FILTER_KEY = '__uncategorized__';

export function normalizeVariant(raw) {
  const value = String(raw || 'A').trim().toUpperCase();
  return value === 'B' || value === 'C' ? value : 'A';
}

export function normalizePickerVariant(raw) {
  const value = String(raw || '1').trim();
  return value === '2' ? '2' : '1';
}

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
    mapped.name_en = english ? 'English name must be at most 100 characters.' : 'الاسم بالإنجليزية يجب ألا يتجاوز 100 حرف.';
  }
  if (rawErrors.target_category_id) {
    mapped.target_category_id = english ? 'Choose another category or Uncategorized.' : 'اختر تصنيفاً آخر أو «غير مصنف».';
  }
  return mapped;
}
