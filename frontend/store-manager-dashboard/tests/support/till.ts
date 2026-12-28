import type { Browser } from '@e2e-dev/web';
import { expect } from 'e2e';
import { browserApi } from './staffSignIn';

/** Two Enters closer than 300 ms are one press, so a person's next Enter comes later. */
export async function pressEnter(browser: Browser) {
  await afterLastEnter();
  await browser.keyboard.press('Enter');
}

/** Holds Enter down: the first press reaches the page, and once `reached` holds the keyboard repeats it. */
export async function holdEnter(browser: Browser, reached: () => Promise<void>) {
  await afterLastEnter();
  await browser.keyboard.down('Enter');
  await reached();
  await browser.keyboard.down('Enter');
  await browser.keyboard.up('Enter');
}

/**
 * Doubles Enter: once `reached` holds after the first, a second one comes that says it was pressed 100 ms after it. The
 * page reads the time from the key itself, so a slow machine changes nothing.
 */
export async function doubleEnter(browser: Browser, reached: () => Promise<void>) {
  await afterLastEnter();
  const enter = (at?: number) => browser.evaluate((time: number | undefined) => {
    const key = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true });
    if (time !== undefined) Object.defineProperty(key, 'timeStamp', { value: time });
    document.activeElement!.dispatchEvent(key);
    return key.timeStamp;
  }, at);
  const first = await enter();
  await reached();
  await enter(first + 100);
}

const afterLastEnter = () => new Promise((resolve) => { setTimeout(resolve, 350); });

/** A code scanner: a very fast keyboard that ends with Enter. */
export async function scan(browser: Browser, code: string) {
  await browser.evaluate((text: string) => {
    for (const key of [...text, 'Enter']) {
      (document.activeElement ?? document.body).dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
    }
  }, code);
}

/** Sells through the API, as the till does. */
export async function sell(browser: Browser, products: { id: number; quantity: number }[], total: string): Promise<string> {
  const tab = crypto.randomUUID();
  let lease;
  // A test that ended on the till holds it for up to 15 s more.
  await expect.poll(async () => {
    lease = await browserApi(browser, '/api/store-manager/pos/draft/lease', 'POST', { tab_id: tab });
    return lease.status;
  }, { timeout: 20_000 }).toBe(200);
  let { revision, state } = lease.payload;
  // A finished sale stays on the till until «بيع جديد».
  if (state !== 'editing') {
    const next = await browserApi(browser, '/api/store-manager/pos/draft/edit', 'POST', { tab_id: tab, revision });
    expect(next.status).toBe(200);
    ({ revision, state } = next.payload);
  }
  expect(state).toBe('editing');
  for (const { id, quantity } of products) {
    const line = await browserApi(browser, '/api/store-manager/pos/draft/line', 'PUT', { tab_id: tab, revision, product_id: id, quantity });
    expect(line.status).toBe(200);
    revision = line.payload.revision;
  }
  const draft = { tab_id: tab, revision };
  expect((await browserApi(browser, '/api/store-manager/pos/draft/review', 'POST', draft)).status).toBe(200);
  const sold = await browserApi(browser, '/api/store-manager/pos/draft/sale', 'POST', { ...draft, confirmation_key: crypto.randomUUID(), prices: [], final_total: total });
  expect(sold.status).toBe(201);
  expect((await browserApi(browser, '/api/store-manager/pos/draft/edit', 'POST', draft)).status).toBe(200);
  expect((await browserApi(browser, '/api/store-manager/pos/draft/lease', 'DELETE', { tab_id: tab })).status).toBe(204);
  return sold.payload.sale.sale_number;
}

export async function product(browser: Browser, name: string) {
  const found = await browserApi(browser, '/api/store-manager/pos/products?search=' + encodeURIComponent(name));
  return found.payload.data.products.find((row) => row.name === name);
}
