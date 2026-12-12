// PROTOTYPE ONLY (#252 round 2): the scene editor's extra customer copy. The shared strings
// stay in pages/SceneEditor/sceneEditorCopy.js. «المنتج», «طلب مخصص», digits 0-9, no em dashes.

const ar = {
  original: 'الأصل',
  result: 'النتيجة',
  compare: 'المقارنة بين الأصل والنتيجة',
  canvasEmptyTitle: 'ابدأ بصورة منتج',
  canvasEmptyBody: 'ارفع صورة من جهازك أو اختر منتجاً من الكتالوج، ثم صِف المشهد الذي تريده.',
  dropHere: 'أفلت الصورة هنا',
  uploadPhoto: 'رفع صورة',
  photoTools: 'الصورة',
  catalogTitle: 'اختر منتجاً من الكتالوج',
  searchLabel: 'ابحث عن منتج',
  searchPlaceholder: 'اسم المنتج',
  noMatch: 'لا منتجات تطابق بحثك.',
  close: 'إغلاق',
  slow: 'يستغرق التوليد وقتاً أطول من المعتاد. ما زلنا نعمل عليه، ويبقى في «توليداتي السابقة» إن غادرت الصفحة.',
  unavailableTitle: 'خدمة توليد المشاهد غير متاحة',
  limitTitle: 'وصلت إلى حد التوليد',
  errorTitle: 'تعذّر إنشاء المشهد',
  historyEmpty: 'لا توليدات سابقة بعد. ستظهر هنا آخر 3 مشاهد تولّدها.',
  // Round 6
  catalogButton: 'اختيار من الكتالوج',
  replacePhoto: 'تغيير الصورة',
  resultEmptyIcon: 'اختر صورة واكتب وصف المشهد، ثم اضغط زر التوليد في آخر الحقل.',
  // Variant D
  dSlotEmpty: 'أضف صورة المنتج',
  dCatalogLink: 'من الكتالوج',
  dSlotHint: 'اسحب صورة إلى هنا أو انقر للاختيار',
  dStageEmptyTitle: 'سيظهر منتجك هنا، في المكان الذي تصفه',
  dStageEmptyBody: 'أضف صورة المنتج في الأعلى، ثم صِف المكان الذي تتخيله فيه في بيتك.',
  dStageReady: 'صِف المكان في الحقل أعلاه، ثم اضغط زر التوليد.',
  dSceneWords: 'الوصف:',
  dRestore: (prompt) => `إعادة فتح المشهد: ${prompt ?? ''}`,
  dShowing: 'معروض الآن',
};

const en = {
  original: 'Original',
  result: 'Result',
  compare: 'Compare the original and the result',
  canvasEmptyTitle: 'Start with a product photo',
  canvasEmptyBody: 'Upload a photo from your device or choose a product from the catalog, then describe the scene you want.',
  dropHere: 'Drop the photo here',
  uploadPhoto: 'Upload a photo',
  photoTools: 'Photo',
  catalogTitle: 'Choose a product from the catalog',
  searchLabel: 'Search for a product',
  searchPlaceholder: 'Product name',
  noMatch: 'No products match your search.',
  close: 'Close',
  slow: 'This scene is taking longer than usual. We are still working on it, and it stays in your previous generations if you leave.',
  unavailableTitle: 'Scene generation is unavailable',
  limitTitle: 'You reached the generation limit',
  errorTitle: 'The scene could not be created',
  historyEmpty: 'No previous generations yet. Your last 3 scenes will appear here.',
  // Round 6
  catalogButton: 'Choose from the catalog',
  replacePhoto: 'Change the photo',
  resultEmptyIcon: 'Choose a photo and describe the scene, then press the generate button at the end of the field.',
  // Variant D
  dSlotEmpty: 'Add the product photo',
  dCatalogLink: 'From the catalog',
  dSlotHint: 'Drag a photo here or click to choose',
  dStageEmptyTitle: 'Your product will appear here, in the place you describe',
  dStageEmptyBody: 'Add the product photo above, then describe where in your home you picture it.',
  dStageReady: 'Describe the place in the field above, then press the generate button.',
  dSceneWords: 'Description:',
  dRestore: (prompt) => `Reopen the scene: ${prompt ?? ''}`,
  dShowing: 'Showing now',
};

export function getSceneEditor252Copy(english) {
  return english ? en : ar;
}
