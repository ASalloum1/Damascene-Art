// PROTOTYPE ONLY (#252): the extra customer copy of scene editor variants B and C. The shared
// strings stay in pages/SceneEditor/sceneEditorCopy.js. «طلب مخصص», digits 0-9, no em dashes.

const ar = {
  promptPlaceholder: 'مثلاً: ضع المنتج على طاولة رخامية مع إضاءة الصباح',
  subtitle: 'اختر صورة المنتج، صِف المكان الذي تتخيله فيه، ودع الذكاء الاصطناعي يضعه في مشهد فني.',
  steps: ['اختر صورة المنتج', 'صِف المشهد', 'النتيجة'],
  stepDone: 'تم',
  ideasLabel: 'أفكار للوصف',
  ideas: ['على طاولة رخامية بإضاءة الصباح', 'في ركن مجلس دمشقي مساءً', 'على رف خشبي بجانب نافذة'],
  before: 'قبل',
  after: 'بعد',
  original: 'الأصل',
  result: 'النتيجة',
  useForOrder: 'استخدم في طلب مخصص',
  resultEmpty: 'ستظهر النتيجة هنا بعد التوليد.',
  canvasEmptyTitle: 'ابدأ بصورة منتج',
  canvasEmptyBody: 'ارفع صورة من جهازك أو اختر منتجاً من الكتالوج، ثم صِف المشهد الذي تريده.',
  sourcePanel: 'الصورة',
  slow: 'يستغرق التوليد وقتاً أطول من المعتاد. ما زلنا نعمل عليه، ويبقى في «توليداتي السابقة» إن غادرت الصفحة.',
  unavailableTitle: 'خدمة توليد المشاهد غير متاحة',
  limitTitle: 'وصلت إلى حد التوليد',
  errorTitle: 'تعذّر إنشاء المشهد',
  historyEmpty: 'لا توليدات سابقة بعد. ستظهر هنا آخر 3 مشاهد تولّدها.',
};

const en = {
  promptPlaceholder: 'For example: put the product on a marble table in morning light',
  subtitle: 'Choose a photo of the product, describe where you picture it, and let AI place it in an artistic scene.',
  steps: ['Choose a product photo', 'Describe the scene', 'The result'],
  stepDone: 'Done',
  ideasLabel: 'Ideas',
  ideas: ['On a marble table in morning light', 'In a Damascene sitting room at dusk', 'On a wooden shelf by a window'],
  before: 'Before',
  after: 'After',
  original: 'Original',
  result: 'Result',
  useForOrder: 'Use in a custom order',
  resultEmpty: 'The result appears here once it is generated.',
  canvasEmptyTitle: 'Start with a product photo',
  canvasEmptyBody: 'Upload a photo from your device or choose a product from the catalog, then describe the scene you want.',
  sourcePanel: 'Photo',
  slow: 'This scene is taking longer than usual. We are still working on it, and it stays in your previous generations if you leave.',
  unavailableTitle: 'Scene generation is unavailable',
  limitTitle: 'You reached the generation limit',
  errorTitle: 'The scene could not be created',
  historyEmpty: 'No previous generations yet. Your last 3 scenes will appear here.',
};

export function getSceneEditor252Copy(english) {
  return english ? en : ar;
}
