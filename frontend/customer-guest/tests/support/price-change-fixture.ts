import { credentials } from 'e2e';
import { test } from '@e2e-dev/web';
import { createStaffJar } from './staff-jar.mjs';

export const priceChangeTest = test.extend<{
  changeProductPrice: (name: string, newPrice: number) => Promise<void>;
}>({
  changeProductPrice: async ({ app }, use) => {
    if (!app.baseUrl) throw new Error('Customer app base URL is unavailable.');

    const admin = credentials.user('admin');
    const jar = createStaffJar(app.baseUrl);
    await jar.login(admin.username, process.env.E2E_USER_ADMIN_PASSWORD ?? 'password123');

    const api = (path: string, init: RequestInit = {}) => jar.request(path, {
      ...init,
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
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
