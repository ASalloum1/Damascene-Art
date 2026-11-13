import { credentials } from 'e2e';
import { test } from '@e2e-dev/web';

export const priceChangeTest = test.extend<{
  changeProductPrice: (name: string, newPrice: number) => Promise<void>;
}>({
  changeProductPrice: async ({ app, browser, screen }, use) => {
    if (!app.baseUrl) throw new Error('Customer app base URL is unavailable.');

    const admin = credentials.user('admin');
    let apiBaseUrl: string | null = null;
    await browser.route('**/api/login', async (route) => {
      apiBaseUrl = new URL(route.request.url).origin;
      await route.fallback();
    });

    await app.open('/');
    await screen.getByRole('banner').getByRole('button', 'الدخول').tap();
    await screen.getByLabel('البريد الإلكتروني').fill(admin.username);
    await screen.getByLabel('كلمة المرور').fill(admin.password);
    await screen.getByRole('button', 'تسجيل الدخول').tap();
    await browser.waitForURL(/\/admin\//, { timeout: 10_000 });
    const token = await browser.evaluate(() => window.localStorage.getItem('token'));
    if (typeof token !== 'string') throw new Error('Admin login did not save its API token.');
    await browser.unroute('**/api/login');
    await app.clearState();
    if (!apiBaseUrl) throw new Error('Admin login did not reveal the API base URL.');

    const api = (path: string, init: RequestInit = {}) => fetch(new URL(path, apiBaseUrl!), {
      ...init,
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        Authorization: `Bearer ${token}`,
        ...init.headers,
      },
    });

    let productId: number | null = null;
    let originalPrice: number | null = null;
    const changeProductPrice = async (name: string, newPrice: number) => {
      if (productId === null) {
        const productsResponse = await api('/api/admin/products');
        const productsData = await productsResponse.json();
        const product = productsData?.data?.products?.find((item: { name: string }) => item.name === name);
        if (!productsResponse.ok || !product) {
          throw new Error(`Could not find seeded product "${name}" for the price-change fixture.`);
        }

        productId = Number(product.id);
        originalPrice = Number(product.new_price);
      }

      const response = await api(`/api/admin/products/${productId}`, {
        method: 'PUT',
        body: JSON.stringify({ new_price: newPrice }),
      });
      if (!response.ok) {
        throw new Error(`Could not update product "${name}" for the price-change fixture.`);
      }
    };

    try {
      await use(changeProductPrice);
    } finally {
      if (productId !== null && originalPrice !== null) {
        const response = await api(`/api/admin/products/${productId}`, {
          method: 'PUT',
          body: JSON.stringify({ new_price: originalPrice }),
        });
        if (!response.ok) throw new Error('Could not restore the seeded product price after the test.');
      }
    }
  },
});
