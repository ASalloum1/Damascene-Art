/**
 * API Configuration
 * Central place to manage API settings
 * Change BASE_URL here to update it everywhere in the app
 */

const customerSessionPreview = import.meta.env.VITE_CUSTOMER_SESSION_PREVIEW !== 'false';

export const API_CONFIG = {
  CUSTOMER_SESSION_PREVIEW: customerSessionPreview,
  // Base URL for all API requests
  BASE_URL: customerSessionPreview ? '' : (import.meta.env.VITE_API_BASE_URL ?? 'http://127.0.0.1:8000'),

  // Endpoints
  ENDPOINTS: {
    specialOrders: '/api/customers/special-orders',
    contactUs: '/api/contact',
    products: '/api/customers/products',
    productDetails: '/api/customers/products/details',
    login: customerSessionPreview ? '/api/customers/login' : '/api/login',
    register: '/api/customers/register',
    visualSearch: '/api/visual-search',
    visualSearchClick: '/api/visual-search/click',
    chat: '/api/chat',
    chatHealth: '/api/chat/health',
    // Scene generation — customer flow (§2.1, §2.2 of
    // docs/scene-generation-integration.md). Strings are verbatim; do not
    // edit without coordinated changes to the integration doc.
    sceneCustomerEdit: customerSessionPreview ? '/api/customers/scene/customer-edit' : '/api/scene/customer-edit',
    sceneCustomerEditUsedInOrder: (id) => `${customerSessionPreview ? '/api/customers' : '/api'}/scene/customer-edit/${id}/used-in-order`,
  },

  BEARER_TOKEN: customerSessionPreview ? undefined : import.meta.env.VITE_SPECIAL_ORDERS_BEARER_TOKEN,

  // Request headers
  DEFAULT_HEADERS: {
    'Content-Type': 'application/json',
    'ngrok-skip-browser-warning': 'true',
  },
};

export default API_CONFIG;
