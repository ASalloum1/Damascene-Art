import { countWords } from '../../../../../shared/countWords.mjs';
import { displayCategoryName } from '../../../../../shared/displayCategoryName.mjs';

export const UNCATEGORIZED_FILTER_KEY = '__uncategorized__';

/**
 * What saving a new order did: `saved`; `stale`, the list was reloaded so the draft is gone;
 * `failed`, nothing changed and the draft can be saved again.
 */
export const REORDER_RESULT = { saved: 'saved', stale: 'stale', failed: 'failed' };

/**
 * After a preposition («يحتوي على …») Arabic takes the genitive dual «منتجين»;
 * a standalone count keeps «منتجان».
 */
export function productCountLabel(count, english, options) {
  if (!english && !Number(count)) return 'لا توجد منتجات';
  return countWords('product', count, english ? 'en' : 'ar', options);
}

/** What customers see after the switch of a category changed; `category` is the server's answer. */
export function visibilityText(category, english) {
  const name = displayCategoryName(category, english);
  const all = Number(category.products_count);
  const seen = Number(category.shop_products_count);
  if (!category.is_active) {
    if (!all) return english ? `"${name}" is hidden from customers.` : `أُخفي «${name}» عن العملاء.`;
    return english ? `"${name}" is hidden from customers with its products: ${productCountLabel(all, true)}.` : `أُخفي «${name}» عن العملاء مع كل منتجاته: ${productCountLabel(all, false)}.`;
  }
  if (!seen) return english ? `"${name}" is shown, but customers will not see it until one of its products is available.` : `أصبح «${name}» ظاهراً، لكن العملاء لا يرونه حتى يتوفر فيه منتج.`;
  return english ? `"${name}" is back in the store with ${productCountLabel(seen, true)}.` : `عاد «${name}» إلى المتجر، ويرى العملاء فيه الآن ${productCountLabel(seen, false)}.`;
}

/** What hiding a category takes from customers, said before it happens; `category` as the list holds it. */
export function hidingEffect(category, english) {
  const all = Number(category.products_count);
  const seen = Number(category.shop_products_count);
  if (!all) return english ? 'Customers stop seeing this category at once. It is empty, so no product leaves the store with it.' : 'يختفي التصنيف عن العملاء في الحال. هو فارغ، فلا يخرج معه أي منتج من المتجر.';
  const shows = seen ? productCountLabel(seen, english) : english ? 'none' : 'لا شيء';
  return english
    ? `Customers stop seeing this category at once, with all its products: ${productCountLabel(all, true)}.${seen < all ? ` On show to them now: ${shows}.` : ''} Nobody can buy them online until you show the category again. Selling in the branches does not change.`
    : `يختفي التصنيف عن العملاء في الحال مع كل منتجاته: ${productCountLabel(all, false)}.${seen < all ? ` المعروض لهم منها الآن: ${shows}.` : ''} لا يستطيع أحد شراءها أونلاين حتى تُظهر التصنيف من جديد. البيع في الفروع لا يتأثر.`;
}

/**
 * What moving the products of a deleted category means for customers. A hidden category hides its products, and the
 * server keeps them hidden one by one wherever they move. Null when there is nothing to say.
 *
 * @param {object|null} target — null is «غير مصنف»
 */
export function moveEffect(category, target, english) {
  const targetHides = target?.is_active === false;
  if (!Number(category.products_count)) return null;
  if (category.is_active) {
    if (!targetHides) return null;
    return english ? 'That category is hidden, so customers will no longer see these products.' : 'هذا التصنيف مخفي، فلن يرى العملاء هذه المنتجات بعد النقل.';
  }
  if (targetHides) {
    return english
      ? 'These products are hidden now with their category, and stay hidden from customers even if you show that category later. You can show each of them on the products page.'
      : 'هذه المنتجات مخفية الآن مع تصنيفها، وتبقى مخفية عن العملاء، حتى إذا أظهرت ذلك التصنيف لاحقاً. يمكنك إظهار كل منتج منها من صفحة المنتجات.';
  }
  return english
    ? 'These products are hidden now with their category, and stay hidden from customers after the move. You can show any of them on the products page.'
    : 'هذه المنتجات مخفية الآن مع تصنيفها، وتبقى مخفية عن العملاء بعد النقل. يمكنك إظهار أي منتج منها من صفحة المنتجات.';
}

/**
 * @param {object|null} target — null is «غير مصنف»
 * @param {boolean} stayHidden — the server's answer: what moved is still hidden from customers
 */
export function deletedText(category, moved, target, stayHidden, english) {
  const name = displayCategoryName(category, english);
  if (!moved) return english ? `Category "${name}" was deleted.` : `حُذف التصنيف «${name}».`;
  const place = displayCategoryName(target, english);
  const until = target?.is_active === false
    ? (english ? `, even if you show ${place} later.` : `، حتى إذا أظهرت «${place}» لاحقاً.`)
    : (english ? ' until you show it on the products page.' : ' حتى تُظهره من صفحة المنتجات.');
  return english
    ? `Category "${name}" was deleted. ${productCountLabel(moved, true)} moved to ${place}.${stayHidden ? ` What moved stays hidden from customers${until}` : ''}`
    : `حُذف التصنيف «${name}»، ونُقل إلى «${place}» ${productCountLabel(moved, false)}.${stayHidden ? ` يبقى المنقول مخفياً عن العملاء${until}` : ''}`;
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
