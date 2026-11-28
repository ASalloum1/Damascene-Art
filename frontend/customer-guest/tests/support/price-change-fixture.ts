import { credentials } from 'e2e';
import { test } from '@e2e-dev/web';

export const priceChangeTest = test.extend<{
  changeProductPrice: (name: string, newPrice: number) => Promise<void>;
}>({
  changeProductPrice: async ({ app }, use) => {
    if (!app.baseUrl) throw new Error('Customer app base URL is unavailable.');

    const admin = credentials.user('admin');
    // The fixture runs outside the customer browser. #102 will replace this
    // legacy test-only admin authentication with the staff session contract.
    const login = await fetch(new URL('/api/login', app.baseUrl), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ email: admin.username, password: process.env.E2E_USER_ADMIN_PASSWORD ?? 'password123' }),
    });
    if (!login.ok) throw new Error(`Admin fixture login failed (${login.status}).`);
    const { data: { token } = {} } = await login.json();
    if (typeof token !== 'string' || token.length === 0) throw new Error('Admin fixture login returned no API token.');

    const api = (path: string, init: RequestInit = {}) => fetch(new URL(path, app.baseUrl!), {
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
