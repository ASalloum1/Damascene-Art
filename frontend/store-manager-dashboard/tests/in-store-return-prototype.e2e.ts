import { test } from '@e2e-dev/web';
import { expect } from 'e2e';

test('new layout commits two units independently and prevents crediting twice',async({app,screen,browser})=>{
  await app.open('/src/pages/in-store-return-new.prototype.html');
  await screen.getByRole('button','فتح الطلب').tap();
  await screen.getByRole('checkbox','صندوق موزاييك، القطعة ١').check();
  await screen.getByRole('checkbox','صينية نحاسية').check();
  await expect(screen.getByRole('button','تأكيد قرارات الإرجاع')).toBeDisabled();
  for(const name of ['صندوق موزاييك، القطعة ١','صينية نحاسية']){
    await screen.getByRole('radio','سليمة '+name).check();
    await screen.getByRole('radio','قبول الإرجاع '+name).check();
  }
  await screen.getByRole('button','تأكيد قرارات الإرجاع').tap();
  await expect(browser.locator('#result')).toContainText('تم استلام ٢ من ٢');
  await expect(browser.locator('#result')).toContainText('صندوق موزاييك · المتبقي للإرجاع ١ · متاح الميدان ٨');
  await expect(browser.locator('#result')).toContainText('صينية نحاسية · المتبقي للإرجاع ٠ · متاح الميدان ٤');
  await expect(screen.getByRole('checkbox','صندوق موزاييك، القطعة ١')).toBeDisabled();
});

