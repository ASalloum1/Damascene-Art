/** A category's name in the interface language, Arabic as the fallback (ADR 0038); none is «غير مصنف». */
export function displayCategoryName(category, english) {
  if (!category) return english ? 'Uncategorized' : 'غير مصنف';
  if (english && category.name_en && category.name_en.trim()) {
    return category.name_en.trim();
  }
  return category.name;
}
