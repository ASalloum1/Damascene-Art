import { test } from '@e2e-dev/web';
import { credentials, expect } from 'e2e';
import { readPageLook } from '../../tests/support/pageLook.mjs';
import { portalApi } from '../../tests/support/portalApi.mjs';
import staff from '../e2e.config.ts';

test('a disabled branch can still reach returns on the phone till', {
  session: 'store-manager', tags: ['live-model'],
}, async ({ app, agent, browser, screen }) => {
  await browser.setViewport({ width: 390, height: 844 });
  await app.open('/store/');
  const storeId = await browser.evaluate(async () => {
    const response = await fetch('/api/store-manager/profile', { headers: { Accept: 'application/json' } });
    return (await response.json()).data.profile.store.id;
  });
  const admin = await portalApi(app.baseUrl!, 'staff', credentials.user('admin').username, staff.credentials.admin.password);
  const route = `/api/admin/stores/${storeId}/status`;
  await admin(route, 'POST', { status: 'disabled' });
  try {
    await app.open('/store/pos');
    await expect(screen.getByText('هذا الفرع معطّل. تواصل مع مدير المتاجر.')).toBeVisible();
    await expect(screen.getByRole('button', 'الإرجاعات والتالف')).toBeEnabled();
    // The model can read words that are almost as pale as the page, so their colour is measured.
    expect((await browser.evaluate(readPageLook)).lowContrast).toEqual([]);
    await agent.assert(
      'On this Arabic phone till, the disabled branch warning is readable in full above the invoice. The camera and invoice review actions look inactive. The returns button looks available. The list of products under that button goes on below the end of the screen, as on any long page. Above that list no text overlaps or is cut off.',
      { vision: 'only', timeout: 120_000 },
    );
  } finally {
    await admin(route, 'POST', { status: 'active' });
  }
});
