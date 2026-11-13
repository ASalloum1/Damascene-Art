import { test } from '@e2e-dev/web';
import { expect } from 'e2e';

test('B follows the shared order through receipt and one shipment across roles', async ({ app, screen }) => {
  await app.open('/prototype/online-order');
  await expect(screen.getByRole('status')).toContainText('الشحن ينتظر صينية نحاسية');
  await expect(screen.getByLabel('الموقع الحالي: بالطريق إلى الأونلاين')).toHaveCount(1);
  await expect(screen.getByRole('button', 'تأكيد التسليم الفعلي للشحن')).toBeDisabled();
  await screen.getByLabel('أنت تشاهد بصفتك').selectOption({ label: 'مدير الميدان' });
  await expect(screen.getByText('الزبونة: سارة أحمد')).toHaveCount(0);
  await expect(screen.getByRole('status')).toContainText('أكّد الأونلاين استلام حصّتك');
  await screen.getByRole('button', 'ابدأ من تجهيز المصدرين').tap();
  await screen.getByRole('button', 'تأكيد التسليم للنقل').tap();
  await expect(screen.getByLabel('الموقع الحالي: بالطريق إلى الأونلاين')).toHaveCount(1);
  await screen.getByLabel('أنت تشاهد بصفتك').selectOption({ label: 'مدير الأونلاين' });
  await screen.getByRole('button', 'تأكيد الاستلام بعد العدّ').tap();
  await expect(screen.getByLabel('الموقع الحالي: مستلم لدى الأونلاين')).toHaveCount(2);
  await expect(screen.getByRole('status')).toContainText('اكتمل الاستلام');
  await screen.getByRole('button', 'تغليف القطعتين بطرد واحد').tap();
  await screen.getByRole('button', 'تأكيد التسليم الفعلي للشحن').tap();
  await expect(screen.getByRole('status')).toContainText('سُلّم طرد واحد');
});

test('B reports a shortage and tracks canceled stock in transit', async ({ app, screen }) => {
  await app.open('/prototype/online-order');
  await screen.getByRole('button', 'ابدأ من تجهيز المصدرين').tap();
  await screen.getByLabel('أنت تشاهد بصفتك').selectOption({ label: 'مدير الميدان' });
  await screen.getByRole('button', 'تبليغ نقص').tap();
  await expect(screen.getByLabel('الموقع الحالي: نقص قيد التحقق')).toHaveCount(1);
  await screen.getByLabel('أنت تشاهد بصفتك').selectOption({ label: 'مدير الأونلاين' });
  await screen.getByRole('button', 'تحققت من التوفر، اعتماد باب شرقي').tap();
  await screen.getByRole('button', 'وصل الصندوق، الصينية بالطريق').tap();
  await screen.getByText('إلغاء الطلب وتحديد وجهات القطع', { exact: true }).tap();
  await screen.getByLabel('وجهة صندوق موزاييك').selectOption({ label: 'إعادتها لرصيد الأونلاين مرة واحدة' });
  await screen.getByLabel('وجهة صينية نحاسية').selectOption({ label: 'استلامها لدى الأونلاين، تبقى خارج المتاح حتى الاستلام' });
  await screen.getByRole('button', 'تأكيد إلغاء الطلب', { exact: true }).tap();
  await expect(screen.getByRole('status')).toContainText('أُلغي الطلب');
  await screen.getByRole('button', 'استلام القطعة الملغاة وإعادتها للرصيد').tap();
  await expect(screen.getByRole('button', 'استلام القطعة الملغاة وإعادتها للرصيد')).toHaveCount(0);
});
