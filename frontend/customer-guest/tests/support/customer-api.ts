import type { Browser } from '@e2e-dev/web';

export type CustomerResponse = { status: number; body: any };

/**
 * One customer API request from the open page, with the page's session cookie
 * and CSRF token, so a test can arrange or clean up cart state without
 * clicking through the shop. The page must already be open on the app.
 */
export function customerRequest(browser: Browser, path: string, method = 'GET', body: unknown = null): Promise<CustomerResponse> {
  return browser.evaluate(async (request: { path: string; method: string; body: unknown }) => {
    const readToken = () => {
      const entry = document.cookie.split('; ').find((part) => part.startsWith('XSRF-CUSTOMER='));
      return entry ? decodeURIComponent(entry.slice('XSRF-CUSTOMER='.length)) : null;
    };
    const headers: Record<string, string> = { Accept: 'application/json', 'Content-Type': 'application/json' };
    if (request.method !== 'GET') {
      if (!readToken()) await fetch('/sanctum/customers/csrf-cookie', { credentials: 'include' });
      headers['X-XSRF-TOKEN'] = readToken() ?? '';
    }
    const response = await fetch(request.path, {
      method: request.method,
      headers,
      credentials: 'include',
      body: request.body === null ? undefined : JSON.stringify(request.body),
    });
    return { status: response.status, body: await response.json().catch(() => null) };
  }, { path, method, body });
}

/** Adds one of the named seeded product to the signed-in customer's cart. */
export async function addProductToCart(browser: Browser, productName: string): Promise<void> {
  const products = await customerRequest(browser, '/api/customers/products');
  const product = (products.body?.data?.products ?? []).find((item: { name: string }) => item.name === productName);
  if (products.status !== 200 || !product) throw new Error(`Seeded product "${productName}" was not found.`);
  const added = await customerRequest(browser, '/api/customers/product-carts', 'POST', { product_id: product.id, count: 1 });
  if (added.status !== 200 && added.status !== 201) throw new Error(`Adding "${productName}" to the cart answered ${added.status}.`);
}

/** Removes the cart's coupon and every line, so later tests start from an empty cart. */
export async function emptyCart(browser: Browser): Promise<void> {
  // The route is #243's; an older backend answers 404 and has no coupon to clear then.
  await customerRequest(browser, '/api/customers/carts/remove-coupon', 'POST');
  const summary = await customerRequest(browser, '/api/customers/cart-summary');
  for (const line of summary.body?.data?.product_carts ?? []) {
    const removed = await customerRequest(browser, '/api/customers/product-carts/delete', 'POST', { id: line.id });
    if (removed.status !== 200) throw new Error(`Removing cart line ${line.id} answered ${removed.status}.`);
  }
}
