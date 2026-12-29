// A signed-in client of the API in the test process, for what a second person does while the test watches the page.

/**
 * @param {string} baseUrl  the address of the app under test
 * @param {'customers' | 'staff'} portal  each has its own session and CSRF cookie (ADR 0014)
 */
export async function portalApi(baseUrl, portal, email, password) {
  const origin = new URL(baseUrl).origin;
  const cookies = new Map();
  /** @param {unknown} [body] JSON payload for a write. */
  const send = async (path, method = 'GET', body = undefined) => {
    const csrf = cookies.get(portal === 'staff' ? 'XSRF-STAFF' : 'XSRF-CUSTOMER');
    const response = await fetch(new URL(path, origin), {
      method,
      redirect: 'manual',
      headers: {
        Accept: 'application/json',
        Origin: origin,
        Cookie: [...cookies].map(([name, value]) => `${name}=${value}`).join('; '),
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
        ...(method === 'GET' || !csrf ? {} : { 'X-XSRF-TOKEN': decodeURIComponent(csrf) }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    for (const value of response.headers.getSetCookie()) {
      const [pair] = value.split(';');
      cookies.set(pair.slice(0, pair.indexOf('=')), pair.slice(pair.indexOf('=') + 1));
    }
    const payload = await response.json().catch(() => null);
    if (!response.ok) throw new Error(`${method} ${path} answered ${response.status}: ${payload?.message ?? ''}`);
    return payload?.data;
  };
  await send(`/sanctum/${portal}/csrf-cookie`);
  await send(`/api/${portal}/login`, 'POST', { email, password });
  return send;
}

/** A customer buys `count` pieces of a product through the checkout, as in the storefront. @returns {Promise<string>} the order's number */
export async function placeOrder(baseUrl, { email, password }, product, count) {
  const send = await portalApi(baseUrl, 'customers', email, password);
  const { products } = await send('/api/customers/products');
  const { id } = products.find(({ name }) => name === product);
  await send('/api/customers/product-carts', 'POST', { product_id: id, count });
  const { order } = await send('/api/customers/checkout', 'POST', {
    first_name: 'Rama', last_name: 'Ali', phone: '0999000004', country: 'SY', city: 'Damascus', street: 'Bab Touma Street',
    shipping_type: 'standard', payment_method: 'cash_on_delivery',
  });
  return order.order_number;
}
