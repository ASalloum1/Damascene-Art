# المخزون والمشهد التسويقي في إدارة المنتجات A

يضيف هذا المجلد إلى [مرجع إدارة المنتجات A الأصلي](../integration/) الملفات الجديدة والملفات التي تغيّرت في آخر نموذج راجعه صاحب المشروع. تعتمد التجربتان على الصفحة نفسها. في مساحة مؤقتة جديدة، استعد قاعدة المشروع ثم المرجع الأصلي ثم هذا التحديث، بالترتيب التالي من جذر المستودع:

```bash
ref=docs/design-references/approved
preview=$(mktemp -d)
(cd "$ref/integration-inventory-scenes" && sha256sum -c SHA256SUMS) &&
git archive b139b3b171230fd96458c5bfb710bea7dd5fda95 | tar -x -C "$preview"
cp -a "$ref/integration/." "$preview/"
cp -a "$ref/integration-inventory-scenes/frontend" "$preview/"
cd "$preview/frontend/store-manager-dashboard"
npm ci
npm run dev -- --configLoader runner --host 127.0.0.1
```

أضف أحد المسارات التالية إلى عنوان Vite المعروض:

- `/?prototype=product-management&variant=A` لفتح المنتجات. من «إدارة المخزون» جرّب فلتر المنخفض وطلب التعبئة. يتوفر الطلب أيضاً في قائمة الصنف. «حركة اليوم» تعرض الكميات الفعلية في اليوم التجريبي. [قرار الدمج](https://github.com/ASalloum1/Damascene-Art/issues/59#issuecomment-6866616008)
- `/?prototype=product-management&variant=A&scenario=marketing-add` لفتح إضافة المزهرية ومعاينة المشهد وإرفاقه بالطلب.
- `/?prototype=product-management&variant=A&scenario=marketing-edit` لمقارنة صور الصندوق وتكبيرها ثم إرسال طلب التعديل. ملفات العرض الرئيسية هي `BranchInventoryPrototype.jsx` و`MarketingSceneDraftPrototype.jsx` وتربطها `ProductsManagementIntegrationPrototype.jsx` ضمن `src/pages` في تطبيق لوحة مدير الفرع.

هذه نسخة من النموذج الذي جُرّب ببيانات محلية وصور مشهد محفوظة. بعض صور الكتالوج الموروثة تُحمّل من الويب. أخفى النموذج مدخل المشهد المستقل أثناء التجربة؛ القرار اللاحق يُبقي الصفحة المستقلة إضافةً إلى المسارين المحفوظين هنا. [قرار القائمة](https://github.com/ASalloum1/Damascene-Art/issues/59#issuecomment-6869078762) و[مسار استخدام المشهد](https://github.com/ASalloum1/Damascene-Art/issues/59#issuecomment-6869099959)
