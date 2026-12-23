/** A category's name in the interface language, Arabic as the fallback (ADR 0038); none is «غير مصنف». */
export function displayCategoryName(category, english) {
  if (!category) return english ? 'Uncategorized' : 'غير مصنف';
  if (english && category.name_en && category.name_en.trim()) {
    return category.name_en.trim();
  }
  return category.name;
}

/**
 * A catalog row's category names. `categoryName` stays Arabic because the filters compare it; show
 * `categoryNameEn` in the English interface. Both are '' for a product without a category.
 * Lists send the category as an object, or as its Arabic name with `category_english_name`.
 */
export function productCategoryNames(product) {
  const category = product?.category;
  const name = (typeof category === 'string' ? category : category?.name) || '';
  if (!name) return { categoryName: '', categoryNameEn: '' };
  return { categoryName: name, categoryNameEn: displayCategoryName({ name, name_en: product.category_english_name || category.name_en }, true) };
}
