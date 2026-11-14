# دليل التصاميم المعتمدة

تخص هذه المراجع [المواصفة #63](https://github.com/ASalloum1/Damascene-Art/issues/63). يربط الجدول كل واجهة بالتذاكر التي تستخدمها. بقية التذاكر مرجعها معايير القبول في المواصفة والتذكرة نفسها.

| التصميم | التذكرة | المجلد | مسار الفتح |
| --- | --- | --- | --- |
| إدارة المنتجات A | #66، #68، #71 | [integration](integration/) | `/?prototype=product-management` |
| إدارة المخزون وحركة اليوم داخل إدارة المنتجات A | [قرار الدمج](https://github.com/ASalloum1/Damascene-Art/issues/59#issuecomment-6866616008) | [التحديث المشترك](integration-inventory-scenes/) | `/?prototype=product-management&variant=A` ثم «إدارة المخزون» أو «حركة اليوم» |
| المشهد التسويقي داخل طلب إضافة الصنف وتعديل صوره | [صلاحيات المشهد](https://github.com/ASalloum1/Damascene-Art/issues/49#issuecomment-6796571505) | [التحديث المشترك ودليل الفتح](integration-inventory-scenes/README.md) | `/?prototype=product-management&variant=A&scenario=marketing-add` أو `scenario=marketing-edit` على المسار نفسه |
| إضافة البضاعة | #68 | [intake](intake/) | `/?prototype=product-intake` |
| مراجعة الطلبات D | #68 | [review](review/) | `/store/?prototype=product-request-review&variant=D` |
| تحويل البضاعة | #71 | [transfer](transfer/) | `/?prototype=product-intake&tab=transfers` |
| البيع الحضوري A | #72 | [pos](pos/) | `/store/?prototype=pos&variant=A` |
| طلب الأونلاين B | #70 | [online-order-B](online-order-B/) | `/prototype/online-order` |
| الإرجاع الحضوري | #73 | [in-store-return](in-store-return/) | [فتح ملف HTML](in-store-return/frontend/store-manager-dashboard/src/pages/in-store-return-new.prototype.html) |
| ردّ المبلغ A | #73 | [refund-A](refund-A/) | [فتح ملف HTML](refund-A/frontend/store-manager-dashboard/src/pages/in-store-return-refund.prototype.html) |
| المصاريف وفواتير التجّار C | #74 | [expenses-C](expenses-C/) | `/?prototype=expenses-vendors` |

## فتح نموذج React محلياً

لتجربتَي المخزون والمشهد التسويقي، اتبع [دليل فتح تحديث إدارة المنتجات A](integration-inventory-scenes/README.md). لبقية النماذج، حدّد اسم مجلد النموذج في الأمر الأول من جذر المشروع. يشغّل المثال نموذج إدارة المنتجات الأصلي.

```bash
design=integration
preview=$(mktemp -d)
git archive b139b3b171230fd96458c5bfb710bea7dd5fda95 | tar -x -C "$preview"
cp -a "docs/design-references/approved/$design/." "$preview/"
cd "$preview/frontend/store-manager-dashboard"
npm ci
npm run dev -- --configLoader runner --host 127.0.0.1
```

أضف مسار الفتح من الجدول إلى عنوان Vite الظاهر في الطرفية. لنموذجي الإرجاع افتح ملف HTML المحلي مباشرة. دليل المصدر [README.md](README.md) وبصمات ملفاته [SHA256SUMS](SHA256SUMS) محفوظان من أرشيف التصاميم.
