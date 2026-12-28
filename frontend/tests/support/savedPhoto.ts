export async function movePhoto({ gallery, expect }, from: number, to: number, english = false) {
  const count = await gallery.getByRole('article').count();
  const handle = gallery.getByRole('button', english ? `Move photo ${from} of ${count}` : `نقل الصورة ${from} من ${count}`);
  await handle.tap();
  const menu = gallery.getByRole('menu', english ? 'Move to position' : 'انقل إلى المكان');
  await expect(menu.getByRole('menuitemradio')).toHaveCount(count);
  await expect(menu.getByRole('menuitemradio', String(from))).toHaveAttribute('aria-checked', 'true');
  await menu.getByRole('menuitemradio', String(to)).tap();
}

// Confirming a saved photo must leave its card and every other card in place.
async function galleryLayout(browser) {
  return browser.evaluate(() => {
    const box = (node: Element) => {
      const { x, y, width, height } = node.getBoundingClientRect();
      return { x, y, width, height };
    };
    return [...document.querySelectorAll('[role="dialog"] article[aria-label]')].map((card) => ({
      card: box(card),
      actions: box(card.querySelector('button[aria-label^="Delete photo "], button[aria-label^="حذف الصورة "]')!.parentElement!),
    }));
  });
}

export async function checkPhotoConfirmation({ browser, screen, gallery, expect }, position: number, english: boolean) {
  const label = english ? `Delete photo ${position}` : `حذف الصورة ${position}`;
  const trigger = gallery.getByRole('button', label);
  const card = gallery.getByRole('article', english ? `Product photo ${position}` : `صورة المنتج رقم ${position}`);
  const popup = card.getByRole('group', english ? `Confirm deleting photo ${position}` : `تأكيد حذف الصورة ${position}`);
  const cancel = popup.getByRole('button', english ? 'Cancel' : 'إلغاء');
  const requests: string[] = [];
  const route = /\/api\/(admin|online-manager)\/products\/\d+\/images\b/;
  await browser.route(route, (intercept) => {
    requests.push(intercept.request.method);
    return intercept.continue();
  });
  for (const viewport of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
    await browser.setViewport(viewport);
    await expect(trigger).toBeEnabled();
    await browser.evaluate(async (name: string) => {
      const button = document.querySelector(`article button[aria-label="${name}"]`)!;
      button.scrollIntoView({ block: 'center', behavior: 'instant' });
      await Promise.all(button.closest('[role="dialog"]')!.getAnimations({ subtree: true })
        .filter((animation) => animation.effect?.getTiming().iterations !== Infinity)
        .map((animation) => animation.finished.catch(() => {})));
    }, label);
    // The window takes its new width a moment after the screen does.
    let before: Awaited<ReturnType<typeof galleryLayout>> = [];
    await expect.poll(async () => {
      const last = JSON.stringify(before);
      before = await galleryLayout(browser);
      return JSON.stringify(before) === last;
    }, { interval: 200 }).toBe(true);
    expect(before.length).toBeGreaterThan(1);
    for (const { card, actions } of before) {
      expect(card.height).toBeGreaterThan(0);
      expect(actions.height).toBeGreaterThan(0);
    }
    for (const action of ['cancel', 'escape', 'outside']) {
      await trigger.tap();
      await expect(cancel).toBeFocused();
      await expect(popup).toHaveAttribute('dir', english ? 'ltr' : 'rtl');
      await expect(popup).toContainText(english ? `Permanently delete photo ${position} from the gallery?` : `حذف الصورة ${position} من المعرض نهائياً؟`);
      await expect(screen.getByRole('dialog', { visible: true })).toHaveCount(1);
      expect(await galleryLayout(browser)).toEqual(before);
      if (action === 'cancel') await cancel.tap();
      else if (action === 'escape') await browser.keyboard.press('Escape');
      else await browser.evaluate(() => document.querySelector<HTMLElement>('main button:enabled')!.focus({ preventScroll: true }));
      await expect(popup).toHaveCount(0);
      await expect(trigger).toBeFocused();
      expect(await galleryLayout(browser)).toEqual(before);
    }
  }
  await browser.unroute(route);
  expect(requests).toEqual([]);
}

export async function confirmOnce({ browser, expect, popup }, path: string, english: boolean) {
  const pending = Promise.withResolvers<void>();
  const requests: string[] = [];
  const pattern = /\/api\/(admin|online-manager)\/products\/\d+\/images\/\d+$/;
  await browser.route(pattern, async (route) => {
    requests.push(`${route.request.method} ${new URL(route.request.url).pathname} ${route.request.postData ?? ''}`.trim());
    await pending.promise;
    await route.continue();
  });
  const confirm = popup.getByRole('button', english ? 'Delete' : 'حذف', { exact: true });
  try {
    await expect(confirm).toBeEnabled();
    await browser.evaluate((label: string) => {
      const button = [...document.querySelectorAll<HTMLButtonElement>('article [role="group"] button')]
        .find((item) => item.textContent?.trim() === label && item.getClientRects().length && getComputedStyle(item).visibility === 'visible')!;
      for (let i = 0; i < 2; i++) button.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    }, english ? 'Delete' : 'حذف');
    await expect(confirm).toBeDisabled();
    await expect(confirm).toHaveAttribute('aria-busy', 'true');
    await expect(popup.getByRole('button', english ? 'Cancel' : 'إلغاء')).toBeDisabled();
    await browser.keyboard.press('Escape');
    await expect(popup).toBeVisible();
    await expect.poll(() => requests.length).toBe(1);
  } finally {
    pending.resolve();
  }
  await expect(popup).toHaveCount(0);
  await browser.unroute(pattern);
  expect(requests).toEqual([`DELETE ${path}`]);
}

export async function publishedPhotos(browser, productId: number) {
  return browser.evaluate(async (id: number) => {
    const response = await fetch('/api/customers/products/details', {
      method: 'POST',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify({ product_id: id }),
    });
    if (!response.ok) throw new Error(`Customer product details returned ${response.status}`);
    const { image, images } = (await response.json()).data.product;
    return { image, images };
  }, productId);
}
