// Catalog discovery on the public customer routes (backend/routes/Customers.php):
//   GET /api/customers/categories?sold_out=            -> data.categories: Category[]
//   GET /api/customers/categories/{category}/products  -> data.category, data.products
//   GET /api/customers/search?q=&category_id=&sold_out= -> data.query, data.products
//   POST /api/customers/products/details {product_id}  -> data.product
//   GET /api/customers/products/{product}/similar      -> data.products
//   GET /api/customers/products/{product}/reviews      -> data.summary, data.reviews
//   GET /api/customers/store-feedback/highlights       -> data.reviews
// Search and similar products share the public review average (ADR 0031).
// CustomerReviewService returns visible reviews only.
// None of them names the supplying branch, and the storefront never sends one (ADR 0041).
import { resolveImageUrl } from '../utils/imageUrl.js';
import { readJson } from '../utils/customerApi.js';
import { AR_LOCALE } from '../utils/locale.js';

const JSON_HEADERS = {
  Accept: 'application/json',
  'ngrok-skip-browser-warning': 'true',
};

async function requestJson(url, signal, label, init = { method: 'GET', headers: JSON_HEADERS }) {
  const response = await fetch(url, { ...init, signal });
  const data = await readJson(response);
  if (!response.ok) {
    const error = new Error(`${label}: HTTP ${response.status}`);
    error.status = response.status;
    throw error;
  }
  return data?.data ?? {};
}

function toNumber(value) {
  const number = Number.parseFloat(value);
  return Number.isFinite(number) ? number : null;
}

/** Maps one catalog product to the shape ProductCard reads, plus the fields filters and sort need. */
export function mapCatalogProduct(product) {
  // The server's rule (CustomerPortalService::catalogPrice, the cart): the new price,
  // else the old one. The product details, category and wishlist rows send no `price`.
  const price = toNumber(product.price) ?? toNumber(product.new_price) ?? toNumber(product.old_price) ?? 0;
  const oldPrice = toNumber(product.old_price);
  return {
    id: product.id,
    name: product.name,
    // The English display name, or null to use the saved name (ADR 0038).
    englishName: product.english_name || null,
    price,
    // Show a struck-through price only when it is really higher.
    oldPrice: oldPrice !== null && oldPrice > price ? oldPrice : null,
    image: resolveImageUrl(product.image),
    rating: toNumber(product.average_rate) ?? 0,
    cat: product.category?.name ?? '',
    // The category's name for the English interface, or null for the Arabic one (#327).
    catEnglish: product.category?.english_name || null,
    categoryId: product.category?.id ?? null,
    inStock: product.in_stock === true,
    createdAt: product.created_at ? Date.parse(product.created_at) || 0 : 0,
  };
}

/** One visible product as the server sends it. A hidden or missing one throws with status 404 or 422. */
export async function fetchProductDetails(baseUrl, productId, signal) {
  const data = await requestJson(`${baseUrl}/api/customers/products/details`, signal, 'fetchProductDetails', {
    method: 'POST',
    headers: { ...JSON_HEADERS, 'Content-Type': 'application/json' },
    body: JSON.stringify({ product_id: productId }),
  });
  return data.product;
}

/**
 * A category's name in the interface language (#327): in English, the staff's English
 * name or its translation (`englishName`, or `english_name` as the API sends it), else the
 * Arabic name.
 */
export function categoryLabel(category, english) {
  return (english && (category?.englishName || category?.english_name)) || category?.name || '';
}

function mapCategory(category) {
  return { id: category.id, name: category.name, englishName: category.english_name || null };
}

/**
 * Categories as { id, name, englishName, productCount }, in the saved order. The backend lists only
 * categories with visible, available products (with `soldOut`, visible sold-out ones) and counts
 * each such product once.
 */
export async function fetchCategories(baseUrl, signal, { soldOut = false } = {}) {
  const data = await requestJson(`${baseUrl}/api/customers/categories${soldOut ? '?sold_out=1' : ''}`, signal, 'fetchCategories');
  const categories = Array.isArray(data.categories) ? data.categories : [];
  return categories.map((category) => ({
    ...mapCategory(category),
    productCount: toNumber(category.products_count) ?? 0,
  }));
}

/** One category ({ id, name, englishName }) and its products. A missing category throws with status 404. */
export async function fetchCategoryProducts(baseUrl, categoryId, signal) {
  const data = await requestJson(
    `${baseUrl}/api/customers/categories/${encodeURIComponent(categoryId)}/products`,
    signal,
    'fetchCategoryProducts',
  );
  return {
    category: data.category ? mapCategory(data.category) : null,
    products: (Array.isArray(data.products) ? data.products : []).map(mapCatalogProduct),
  };
}

/**
 * All visible products available online that match the given filters, or with `soldOut` the
 * visible ones that are not available now (#375). The backend matches `q` against product and
 * category names and returns the full list for paging.
 */
export async function searchProducts(baseUrl, { q, categoryId, soldOut = false } = {}, signal) {
  const params = new URLSearchParams();
  if (q) params.set('q', q);
  if (categoryId) params.set('category_id', String(categoryId));
  if (soldOut) params.set('sold_out', '1');
  const query = params.toString();
  const data = await requestJson(
    `${baseUrl}/api/customers/search${query ? `?${query}` : ''}`,
    signal,
    'searchProducts',
  );
  return (Array.isArray(data.products) ? data.products : []).map(mapCatalogProduct);
}

/**
 * Up to four in-stock products like this one (FR-021): same category first,
 * then the closest price within 20%. A hidden or unknown product throws with status 404.
 */
export async function fetchSimilarProducts(baseUrl, productId, signal) {
  const data = await requestJson(
    `${baseUrl}/api/customers/products/${encodeURIComponent(productId)}/similar`,
    signal,
    'fetchSimilarProducts',
  );
  return (Array.isArray(data.products) ? data.products : []).map(mapCatalogProduct);
}

// Keeps the API's field names, which the review components read.
function mapPublicReview(review) {
  return {
    author: review.author ?? null,
    rating: Number(review.rating) || 0,
    text: review.text ?? '',
    submitted_at: review.submitted_at ?? null,
    reply: review.reply ?? null,
  };
}

/**
 * A product's visible reviews, newest first, and their summary. The summary's
 * average is the one the product header shows. `rating` (1 to 5) lists only the
 * reviews with that many stars; the summary still counts every review.
 * A hidden or unknown product throws with status 404.
 */
export async function fetchProductReviews(baseUrl, productId, signal, { rating } = {}) {
  const query = rating ? `?rating=${encodeURIComponent(rating)}` : '';
  const data = await requestJson(
    `${baseUrl}/api/customers/products/${encodeURIComponent(productId)}/reviews${query}`,
    signal,
    'fetchProductReviews',
  );
  const summary = data.summary ?? {};
  return {
    summary: {
      average: toNumber(summary.average),
      count: Number(summary.count) || 0,
      distribution: summary.distribution ?? {},
    },
    reviews: (Array.isArray(data.reviews) ? data.reviews : []).map(mapPublicReview),
  };
}

/** The newest published store ratings that have text, for the home page's testimonials. */
export async function fetchStoreHighlights(baseUrl, signal) {
  const data = await requestJson(`${baseUrl}/api/customers/store-feedback/highlights`, signal, 'fetchStoreHighlights');
  return (Array.isArray(data.reviews) ? data.reviews : []).map(mapPublicReview);
}

/** Formats a count in 0-9 with "," grouping (ADR 0037). */
export function formatCount(value) {
  return Number(value).toLocaleString(AR_LOCALE);
}
