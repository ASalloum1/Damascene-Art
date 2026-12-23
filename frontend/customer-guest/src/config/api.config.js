/**
 * API Configuration
 * Central place to manage API settings
 * Change BASE_URL here to update it everywhere in the app
 */

export const API_CONFIG = {
  // Base URL for all API requests
  BASE_URL: '',

  // Endpoints
  ENDPOINTS: {
    specialOrders: '/api/customers/special-orders',
    contactUs: '/api/contact',
    products: '/api/customers/products',
    productDetails: '/api/customers/products/details',
    login: '/api/customers/login',
    // «الدخول عبر Google» (#390, ADR 0057)
    signInOptions: '/api/customers/sign-in-options',
    googleStart: '/api/customers/google/start',
    googleVerify: '/api/customers/google/verify',
    googleLogin: '/api/customers/google/login',
    register: '/api/customers/register',
    // Account activation (#383, ADR 0055)
    activation: '/api/customers/activation',
    activationLink: '/api/customers/activation-link',
    // Forgotten password (#384, ADR 0055)
    passwordResetLink: '/api/customers/password-reset-link',
    passwordResetCheck: '/api/customers/password-reset/check',
    passwordReset: '/api/customers/password-reset',
    // The link sent to a new email (#385, ADR 0055)
    emailConfirmation: '/api/customers/email-confirmation',
    visualSearch: '/api/visual-search',
    visualSearchClick: '/api/visual-search/click',
    chat: '/api/chat',
    chatHealth: '/api/chat/health',
    // Scene generation — customer flow (§2.1, §2.2 of
    // docs/scene-generation-integration.md). Strings are verbatim; do not
    // edit without coordinated changes to the integration doc.
    sceneCustomerEdit: '/api/customers/scene/customer-edit',
    sceneCustomerEditUsedInOrder: (id) => `/api/customers/scene/customer-edit/${id}/used-in-order`,
    // «توليداتي السابقة»: the customer's latest saved edits (docs/api.md).
    sceneCustomerEdits: '/api/customers/scene/customer-edits',
  },

  // Request headers
  DEFAULT_HEADERS: {
    'Content-Type': 'application/json',
    'ngrok-skip-browser-warning': 'true',
  },
};

export default API_CONFIG;
