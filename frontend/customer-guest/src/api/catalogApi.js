// Catalog discovery on the public customer routes (backend/routes/Customers.php):
//   GET /api/customers/categories                      -> data.categories: Category[]
//   GET /api/customers/categories/{category}/products  -> data.category, data.products
//   GET /api/customers/search?q=&category_id=          -> data.query, data.products
//   GET /api/customers/products/{product}/similar      -> data.products
//   GET /api/customers/products/{product}/reviews      -> data.summary, data.reviews
//   GET /api/customers/store-feedback/highlights       -> data.reviews
// Products from search and similar come from CustomerPortalService::mapCatalogProduct;
// reviews from CustomerReviewService, which returns visible reviews only (ADR 0031).
// None of them names the supplying branch, and the storefront never sends one (ADR 0041).
import { resolveImageUrl } from '../utils/imageUrl.js';
import { readJson } from '../utils/customerApi.js';
import { AR_LOCALE } from '../utils/locale.js';

const JSON_HEADERS = {
  Accept: 'application/json',
  'ngrok-skip-browser-warning': 'true',
};

async function getJson(url, signal, label) {
  const response = await fetch(url, { method: 'GET', headers: JSON_HEADERS, signal });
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
    // The name for the English interface, or null for the saved name (#264). Only the
    // request flow shows it so far.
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
    inStock: Number(product.amount) > 0,
    createdAt: product.created_at ? Date.parse(product.created_at) || 0 : 0,
  };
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
 * categories that hold a visible product and counts only visible products.
 */
export async function fetchCategories(baseUrl, signal) {
  const data = await getJson(`${baseUrl}/api/customers/categories`, signal, 'fetchCategories');
  const categories = Array.isArray(data.categories) ? data.categories : [];
  return categories.map((category) => ({
    ...mapCategory(category),
    productCount: toNumber(category.products_count) ?? 0,
  }));
}

/** One category ({ id, name, englishName }) and its products. A missing category throws with status 404. */
export async function fetchCategoryProducts(baseUrl, categoryId, signal) {
  const data = await getJson(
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
 * Products matching every given filter. The backend matches `q` against the
 * product and category names; with no filters it returns every product.
 */
export async function searchProducts(baseUrl, { q, categoryId } = {}, signal) {
  const params = new URLSearchParams();
  if (q) params.set('q', q);
  if (categoryId) params.set('category_id', String(categoryId));
  const query = params.toString();
  const data = await getJson(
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
  const data = await getJson(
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
  const data = await getJson(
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
  const data = await getJson(`${baseUrl}/api/customers/store-feedback/highlights`, signal, 'fetchStoreHighlights');
  return (Array.isArray(data.reviews) ? data.reviews : []).map(mapPublicReview);
}

/** Formats a count in 0-9 with "," grouping (ADR 0037). */
export function formatCount(value) {
  return Number(value).toLocaleString(AR_LOCALE);
}
