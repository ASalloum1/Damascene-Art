import { test } from '@e2e-dev/web';
import { expect } from 'e2e';

declare const refundEntries: Array<{amount:number,reason:string,note:string}>;
declare const stocks: Record<string,{stock:number}>;

const openOrder=async(app:any,screen:any,variant='A')=>{
  await app.open('/src/pages/in-store-return-refund.prototype.html?variant='+variant);
  await screen.getByRole('button','فتح الطلب').tap();
};

const accept=async(screen:any,name:string,condition='سليمة')=>{
  await screen.getByRole('checkbox',name).check();
  await screen.getByRole('radio',condition+' '+name).check();
  await screen.getByRole('radio','قبول الإرجاع '+name).check();
};

test('piece cards toggle selection by clicking content and using the keyboard',async({app,screen,browser})=>{
  await openOrder(app,screen);
  await expect(browser.locator('#lookup-status')).toHaveText('');
  await browser.locator('#piece-0 img').click();
  await expect(screen.getByRole('checkbox','صندوق موزاييك، القطعة ١')).toBeChecked();
  await expect(browser.locator('#piece-0 .form-row')).toBeVisible();
  await browser.locator('#unit-0').press('Space');
  await expect(screen.getByRole('checkbox','صندوق موزاييك، القطعة ١')).not.toBeChecked();
  await expect(browser.locator('#piece-0 .form-row')).toBeHidden();
});

test('partial return uses item price, records branch cashbox, and cannot pay twice',async({app,screen,browser})=>{
  await openOrder(app,screen,'A');
  await accept(screen,'صندوق موزاييك، القطعة ١');
  await screen.getByRole('button','تأكيد قرارات الإرجاع').tap();
  await expect(browser.locator('#refund-status')).toContainText('الفاتورة بانتظار الصرف');
  await browser.locator('#refund-reason').selectOption({value:'store-error'});
  await expect(browser.locator('#refund-total')).toContainText('١٨٥٬٠٠٠ ل.س');
  await expect(browser.locator('.refund-help')).toHaveCount(0);
  await expect(browser.locator('#cashbox-balance')).toHaveText('٨٠٠٬٠٠٠ ل.س');
  await browser.locator('#refund-reason').selectOption({value:'other'});
  await expect(browser.locator('#manager-note')).toBeVisible();
  await expect(browser.locator('label[for="manager-note"]')).toContainText('تفاصيل السبب (اختياري)');
  await browser.locator('#manager-note').fill('العبوة وصلت متضررة');
  await browser.locator('#refund-reason').selectOption({value:'customer'});
  await expect(browser.locator('#manager-note')).toHaveValue('العبوة وصلت متضررة');
  await expect(browser.locator('label[for="manager-note"]')).toContainText('ملاحظة المدير (اختيارية)');
  await browser.locator('#refund-reason').selectOption({value:'other'});
  await expect(browser.locator('#manager-note')).toHaveValue('العبوة وصلت متضررة');
  await screen.getByRole('button','ردّ المبلغ').tap();
  await expect(browser.locator('#refund-status')).toContainText('تم تسليم المبلغ وتسجيل الاستلام.');
  await expect(browser.locator('#cashbox-balance')).toHaveText('٦١٥٬٠٠٠ ل.س');
  await expect(browser.locator('#refunded-amount')).toHaveText('١٨٥٬٠٠٠ ل.س');
  await expect(browser.locator('#quick-refund')).toBeDisabled();
  expect(await browser.evaluate(()=>refundEntries.length)).toBe(1);
  expect(await browser.evaluate(()=>refundEntries[0].reason)).toBe('other');
  expect(await browser.evaluate(()=>refundEntries[0].note)).toBe('العبوة وصلت متضررة');
});

test('invalid manual amount is rejected while explicit zero is logged',async({app,screen,browser})=>{
  await openOrder(app,screen,'B');
  await accept(screen,'صينية نحاسية');
  await screen.getByRole('button','تأكيد قرارات الإرجاع').tap();
  await browser.locator('#manual-amount').fill('-1');
  await screen.getByRole('button','ردّ المبلغ').tap();
  await expect(browser.locator('#manual-error')).toContainText('أدخل مبلغًا صحيحًا');
  expect(await browser.evaluate(()=>refundEntries.length)).toBe(0);
  await browser.locator('#manual-amount').fill('0');
  await screen.getByRole('button','ردّ المبلغ').tap();
  await expect(browser.locator('#refunded-amount')).toHaveText('٠ ل.س');
  expect(await browser.evaluate(()=>refundEntries.length)).toBe(1);
  await expect(browser.locator('#cashbox-balance')).toHaveText('٨٠٠٬٠٠٠ ل.س');
  expect(await browser.evaluate(()=>stocks.tray.stock)).toBe(4);
  await expect(browser.locator('#piece-2 .return-check')).toBeVisible();
});

test('full arrival damage adds shipping once and shows all three layouts',async({app,screen,browser})=>{
  await openOrder(app,screen,'C');
  await accept(screen,'صندوق موزاييك، القطعة ١');
  await accept(screen,'صندوق موزاييك، القطعة ٢','تالفة');
  await accept(screen,'صينية نحاسية');
  await screen.getByRole('button','تأكيد قرارات الإرجاع').tap();
  await browser.locator('#refund-reason').selectOption({value:'arrival-damage'});
  await expect(browser.locator('#refund-total')).toContainText('٦٤٠٬٠٠٠ ل.س');

  await screen.getByRole('button','ردّ المبلغ').tap();
  await expect(browser.locator('#cashbox-balance')).toHaveText('١٦٠٬٠٠٠ ل.س');
  await browser.locator('#variant-next').click();
  await expect(browser).toHaveURL(/variant=A/);
  await expect(browser.locator('#variant-name')).toContainText('ملخص الفاتورة');
  await browser.locator('#variant-next').click();
  await expect(browser).toHaveURL(/variant=B/);
  await expect(browser.locator('#refund-layout')).toContainText('تفاصيل الفاتورة');
  expect(await browser.evaluate(()=>refundEntries.length)).toBe(1);
});

test('accepting a damaged unit does not pay automatically',async({app,screen,browser})=>{
  await openOrder(app,screen);
  await accept(screen,'صندوق موزاييك، القطعة ١','تالفة');
  await screen.getByRole('button','تأكيد قرارات الإرجاع').tap();
  await expect(browser.locator('#refunded-amount')).toHaveText('٠ ل.س');
  expect(await browser.evaluate(()=>refundEntries.length)).toBe(0);
  await expect(browser.locator('#cashbox-balance')).toHaveText('٨٠٠٬٠٠٠ ل.س');
});

test('refund layouts and other-reason field fit the viewport without horizontal scrolling',async({app,screen,browser})=>{
  for(const viewport of [{width:1280,height:720},{width:390,height:844}]){
    await browser.setViewport(viewport);
    for(const variant of ['A','B','C']){
      await openOrder(app,screen,variant);
      await accept(screen,'صندوق موزاييك، القطعة ١');
      await screen.getByRole('button','تأكيد قرارات الإرجاع').tap();
      await browser.locator('#refund-reason').selectOption({value:'other'});
      await expect(browser.locator('#manager-note')).toBeVisible();
      const width=await browser.evaluate(()=>({scroll:document.documentElement.scrollWidth,client:document.documentElement.clientWidth}));
      expect(width.scroll).toBeLessThanOrEqual(width.client);
      const gap=await browser.evaluate(()=>document.querySelector('#quick-refund')!.getBoundingClientRect().top-document.querySelector('#manual-amount')!.getBoundingClientRect().bottom);
      expect(gap).toBeGreaterThanOrEqual(16);
      if(variant==='A'){
        const geometry=await browser.evaluate(()=>{
          const layout=document.querySelector('#refund-layout')!.getBoundingClientRect();
          const ledger=document.querySelector('#refund-ledger')!.getBoundingClientRect();
          const details=document.querySelector('.refund-details')!.getBoundingClientRect();
          const payment=document.querySelector('.refund-actions')!.getBoundingClientRect();
          return {ledgerGap:ledger.top-layout.bottom,separated:payment.right<=details.left||payment.top>=details.bottom};
        });
        expect(geometry.ledgerGap).toBeGreaterThanOrEqual(24);
        expect(geometry.separated).toBe(true);
      }
    }
  }
});

test('invoice lists each returned unit and its selection can be revised before payment',async({app,screen,browser})=>{
  await openOrder(app,screen,'A');
  await accept(screen,'صندوق موزاييك، القطعة ١');
  await accept(screen,'صندوق موزاييك، القطعة ٢');
  await screen.getByRole('button','تأكيد قرارات الإرجاع').tap();
  expect(await browser.evaluate(()=>stocks.box.stock)).toBe(7);
  await expect(browser.locator('#result')).toHaveCount(0);
  await expect(screen.getByRole('checkbox','صندوق موزاييك، القطعة ١')).toBeDisabled();
  await expect(browser.locator('#invoice-items')).toContainText('صندوق موزاييك، القطعة ١');
  await expect(browser.locator('#invoice-items')).toContainText('صندوق موزاييك، القطعة ٢');
  await expect(browser.locator('#invoice-items')).toContainText('١٨٥٬٠٠٠ ل.س');
  await browser.locator('#refund-reason').selectOption({value:'other'});
  await browser.locator('#manager-note').fill('إرجاع بسبب ملاحظة غير مدرجة');
  await screen.getByRole('button','تعديل القطع').tap();
  await screen.getByRole('checkbox','صندوق موزاييك، القطعة ٢').uncheck();
  await screen.getByRole('button','تأكيد قرارات الإرجاع').tap();
  await expect(browser.locator('#invoice-items')).toContainText('إجمالي القطع المقبولة');
  await expect(browser.locator('#invoice-items')).not.toContainText('صندوق موزاييك، القطعة ٢');
  await expect(browser.locator('#refund-total')).toContainText('١٨٥٬٠٠٠ ل.س');
  await expect(browser.locator('#refund-reason')).toHaveValue('other');
  await expect(browser.locator('#manager-note')).toHaveValue('إرجاع بسبب ملاحظة غير مدرجة');
  await screen.getByRole('button','تعديل القطع').tap();
  await screen.getByRole('checkbox','صندوق موزاييك، القطعة ٢').check();
  await screen.getByRole('checkbox','صينية نحاسية').check();
  await screen.getByRole('radio','سليمة صينية نحاسية').check();
  await screen.getByRole('radio','قبول الإرجاع صينية نحاسية').check();
  await screen.getByRole('button','تأكيد قرارات الإرجاع').tap();
  await expect(browser.locator('#invoice-items')).toContainText('صندوق موزاييك، القطعة ٢');
  await expect(browser.locator('#invoice-items')).toContainText('صينية نحاسية');
  await expect(browser.locator('#refund-total')).toContainText('٦١٥٬٠٠٠ ل.س');
  await expect(browser.locator('#refund-reason')).toHaveValue('other');
  await expect(browser.locator('#manager-note')).toHaveValue('إرجاع بسبب ملاحظة غير مدرجة');
  expect(await browser.evaluate(()=>stocks.box.stock)).toBe(7);
  await expect(browser.locator('#result')).toHaveCount(0);
  await screen.getByRole('button','ردّ المبلغ').tap();
  expect(await browser.evaluate(()=>stocks.box.stock)).toBe(9);
});

 test('manual override survives changing reason and pays only the entered amount',async({app,screen,browser})=>{
  await openOrder(app,screen);
  await accept(screen,'صينية نحاسية');
  await screen.getByRole('button','تأكيد قرارات الإرجاع').tap();
  await browser.locator('#manual-amount').fill('١٠٠٠٠٠');
  await browser.locator('#refund-reason').selectOption({value:'other'});
  await expect(browser.locator('#manual-amount')).toHaveValue('١٠٠٠٠٠');
  expect(await browser.evaluate(()=>stocks.tray.stock)).toBe(3);
  await screen.getByRole('button','ردّ المبلغ').tap();
  await expect(browser.locator('#refunded-amount')).toHaveText('١٠٠٬٠٠٠ ل.س');
  await expect(browser.locator('#cashbox-balance')).toHaveText('٧٠٠٬٠٠٠ ل.س');
  expect(await browser.evaluate(()=>stocks.tray.stock)).toBe(4);
});
