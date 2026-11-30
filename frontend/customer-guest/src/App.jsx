import { useState, useEffect, useTransition, useCallback, useRef } from 'react';
import { ApiProvider } from './context/ApiProvider.jsx';
import { CustomerPrivateVisibilityContext } from './context/customerPrivateVisibilityContext.js';
import { API_CONFIG } from './config/api.config.js';
import { useApi } from './context/apiContext.js';
import { checkCustomerSession, clearCustomer, confirmCustomer, customerFetch, notifyCustomerChange } from './api/customerAuth.js';
import { AuthPreferenceControls, AuthPreferencesProvider } from '../../shared/AuthPreferences.jsx';
import { useAuthPreferences } from '../../shared/authPreferencesContext.js';
import { Navbar } from './components/Navbar.jsx';
import { Footer } from './components/Footer.jsx';
import HomePage from './pages/HomePage.jsx';
import ShopPage from './pages/ShopPage.jsx';
import AboutPage from './pages/AboutPage.jsx';
import ContactPage from './pages/ContactPage.jsx';
import ProductPage from './pages/ProductPage.jsx';
import CartPage from './pages/CartPage.jsx';
import CheckoutPage from './pages/CheckoutPage.jsx';
import ConfirmationPage from './pages/ConfirmationPage.jsx';
import LoginPage from './pages/LoginPage.jsx';
import StaffLoginForm from '../../shared/StaffLoginForm.jsx';
import RegisterPage from './pages/RegisterPage.jsx';
import AccountPage from './pages/AccountPage.jsx';
import AddressesPage from './pages/AddressesPage.jsx';
import MyOrdersPage from './pages/MyOrdersPage.jsx';
import MyReviewsPage from './pages/MyReviewsPage.jsx';
import CategoryPage from './pages/CategoryPage.jsx';
import SearchPage from './pages/SearchPage.jsx';
import WishlistPage from './pages/WishlistPage.jsx';
import TrackingPage from './pages/TrackingPage.jsx';
import CustomOrderPage from './pages/CustomOrderPage.jsx';
import FAQPage from './pages/FAQPage.jsx';
import PrivacyPage from './pages/PrivacyPage.jsx';
import ReturnPolicyPage from './pages/ReturnPolicyPage.jsx';
import NotFoundPage from './pages/NotFoundPage.jsx';
import VisualSearchPage from './pages/VisualSearchPage.jsx';
import SceneEditorPage from './pages/SceneEditor/SceneEditorPage.jsx';
import { ChatbotFab } from './components/ChatbotFab.jsx';
import { ChatbotDrawer } from './components/chatbot/ChatbotDrawer.jsx';
import styles from './App.module.css';

const pages = {
  home: HomePage,
  shop: ShopPage,
  about: AboutPage,
  contact: ContactPage,
  product: ProductPage,
  cart: CartPage,
  checkout: CheckoutPage,
  confirmation: ConfirmationPage,
  login: LoginPage,
  'staff-login': StaffLoginPage,
  register: RegisterPage,
  account: AccountPage,
  addresses: AddressesPage,
  category: CategoryPage,
  search: SearchPage,
  visual: VisualSearchPage,
  'scene-editor': SceneEditorPage,
  wishlist: WishlistPage,
  'my-orders': MyOrdersPage,
  'my-reviews': MyReviewsPage,
  tracking: TrackingPage,
  custom: CustomOrderPage,
  faq: FAQPage,
  privacy: PrivacyPage,
  return: ReturnPolicyPage,
};

const AUTH_REQUIRED_PAGES = new Set([
  'cart',
  'wishlist',
  'checkout',
  'account',
  'addresses',
  'my-orders',
  'my-reviews',
  'tracking',
  'custom',
  'scene-editor',
]);

export default function App() {
  return (
    <AuthPreferencesProvider scope="customer">
      <ApiProvider><AppContent /></ApiProvider>
    </AuthPreferencesProvider>
  );
}

function StaffLoginPage(props) {
  return <AuthPreferencesProvider scope="staff"><StaffLoginForm {...props} /></AuthPreferencesProvider>;
}

function AppContent() {
  const { session } = useApi();
  const { preferences } = useAuthPreferences();
  const english = preferences.language === 'en';
  const [activePage, setActivePage] = useState(() => ({ '/login': 'login', '/register': 'register', '/staff/login': 'staff-login' })[window.location.pathname] || 'home');
  // Optional data for the active page, e.g. { orderId } for order tracking.
  const [pageParams, setPageParams] = useState(null);
  const [isPending, startTransition] = useTransition();
  const [cartCount, setCartCount] = useState(0);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [chatbotOpen, setChatbotOpen] = useState(false);
  const handleToggleChatbot = useCallback(() => setChatbotOpen((v) => !v), []);
  const handleCloseChatbot = useCallback(() => setChatbotOpen(false), []);
  const isLoggedIn = Boolean(session.user);
  const [logoutError, setLogoutError] = useState('');
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const logoutInFlight = useRef(false);
  const [loginRedirectInfo, setLoginRedirectInfo] = useState(null);

  // Number of items in the customer's in-progress cart, for the navbar badge.
  const refreshCartCount = useCallback(async () => {
    if (!isLoggedIn || session.status !== 'ready') {
      setCartCount(0);
      return;
    }
    try {
      const response = await customerFetch('/api/customers/cart-summary', { headers: { 'X-Portal-Activity': 'passive' } });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const data = await response.json();
      setCartCount(Number(data?.data?.items_count) || 0);
    } catch (err) {
      console.error('refreshCartCount: cart summary request failed', err);
      setCartCount(0);
    }
  }, [isLoggedIn, session.status]);

  useEffect(() => {
    if (isLoggedIn) refreshCartCount();
  }, [isLoggedIn, refreshCartCount]);

  useEffect(() => {
    window.scrollTo(0, 0);
    const mainContent = document.getElementById('main-content');
    if (mainContent) {
      mainContent.focus();
    }
  }, [activePage]);

  useEffect(() => {
    const onPopState = () => setActivePage(({ '/login': 'login', '/register': 'register', '/staff/login': 'staff-login' })[window.location.pathname] || 'home');
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  useEffect(() => {
    if (session.status === 'ready' && session.user && ['login', 'register'].includes(activePage)) {
      window.history.replaceState(null, '', '/');
    } else if (session.status === 'ready' && !session.user && AUTH_REQUIRED_PAGES.has(activePage)) {
      window.history.replaceState(null, '', '/login');
    }
  }, [activePage, session.status, session.user]);

  const handleNavigate = (pageId, params = null) => {
    setPageParams(params);
    if (AUTH_REQUIRED_PAGES.has(pageId) && session.status === 'ready' && !isLoggedIn) {
      setLoginRedirectInfo({ intendedPage: pageId });
      window.history.pushState(null, '', '/login');
      startTransition(() => setActivePage('login'));
      setMobileNavOpen(false);
      return;
    }
    if (pageId === 'login' || pageId === 'register') {
      if (isLoggedIn) pageId = 'account';
      else window.history.pushState(null, '', pageId === 'login' ? '/login' : '/register');
    } else if (window.location.pathname === '/login' || window.location.pathname === '/register') {
      window.history.pushState(null, '', '/');
    }
    if (pageId !== 'login' && loginRedirectInfo) {
      setLoginRedirectInfo(null);
    }
    startTransition(() => setActivePage(pageId));
    setMobileNavOpen(false);
  };

  const handleLoginSuccess = (user) => {
    confirmCustomer(user);
    notifyCustomerChange();
    const dest = loginRedirectInfo?.intendedPage ?? (AUTH_REQUIRED_PAGES.has(activePage) ? activePage : 'account');
    setLoginRedirectInfo(null);
    window.history.replaceState(null, '', '/');
    startTransition(() => setActivePage(dest));
  };

  const handleLogout = async () => {
    if (logoutInFlight.current) return;
    logoutInFlight.current = true;
    setIsLoggingOut(true);
    setLogoutError('');
    try {
      const response = await customerFetch('/api/customers/logout', { method: 'POST' });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      clearCustomer();
      notifyCustomerChange();
      setActivePage('home');
      window.history.replaceState(null, '', '/');
    } catch {
      setLogoutError('failed');
    } finally {
      logoutInFlight.current = false;
      setIsLoggingOut(false);
    }
  };

  const guarded = AUTH_REQUIRED_PAGES.has(activePage) || ['login', 'register'].includes(activePage);
  const waiting = guarded && session.status === 'checking';
  const unavailable = guarded && session.status === 'unavailable';
  const shownPage = isLoggedIn && ['login', 'register'].includes(activePage) ? 'account'
    : !isLoggedIn && AUTH_REQUIRED_PAGES.has(activePage) ? 'login' : activePage;
  const ActivePage = pages[shownPage] ?? NotFoundPage;
  const privatePage = isLoggedIn && AUTH_REQUIRED_PAGES.has(shownPage);
  const privateContentHidden = privatePage && session.status !== 'ready';
  const customerIdentity = session.user?.id == null ? 'verified-customer' : String(session.user.id);

  return (
    <>
      <div className={styles.layout}>
        {isPending ? (
          <div className="top-progress" aria-hidden="true" />
        ) : null}
        <Navbar
          activePage={activePage}
          onNavigate={handleNavigate}
          cartCount={isLoggedIn ? cartCount : 0}
          isLoggedIn={isLoggedIn}
          authLanguage={preferences.language}
          onLogout={handleLogout}
          isLoggingOut={isLoggingOut}
          mobileMenuOpen={mobileNavOpen}
          onMobileMenuOpen={() => setMobileNavOpen(true)}
          onMobileMenuClose={() => setMobileNavOpen(false)}
        />
        <main
          id="main-content"
          className={styles.content}
          tabIndex={-1}
          aria-label="محتوى الصفحة"
        >
          {privatePage ? (
            <CustomerPrivateVisibilityContext.Provider value={privateContentHidden}>
              <div
                key={customerIdentity}
                data-customer-private-content
                hidden={privateContentHidden}
                inert={privateContentHidden}
                aria-hidden={privateContentHidden ? 'true' : undefined}
              >
                <ActivePage
                  onNavigate={handleNavigate}
                  onLogout={handleLogout}
                  onCartChange={refreshCartCount}
                  params={pageParams}
                />
              </div>
            </CustomerPrivateVisibilityContext.Provider>
          ) : !waiting && !unavailable ? shownPage === 'login' ? (
            <LoginPage
              onNavigate={handleNavigate}
              onLoginSuccess={handleLoginSuccess}
              requiredFor={loginRedirectInfo?.intendedPage ?? (AUTH_REQUIRED_PAGES.has(activePage) ? activePage : null)}
            />
          ) : (
            <ActivePage
              onNavigate={handleNavigate}
              onLogout={handleLogout}
              onCartChange={refreshCartCount}
              params={pageParams}
            />
          ) : null}
          {waiting ? (
            <section
              className={`${styles.authState} auth-theme-surface auth-theme-card`}
              lang={english ? 'en' : 'ar'}
              dir={english ? 'ltr' : 'rtl'}
              data-auth-theme={preferences.theme}
              role="status"
            >
              <AuthPreferenceControls />
              <p>{english ? 'Checking your session...' : 'جارٍ التحقق من الجلسة...'}</p>
            </section>
          ) : unavailable ? (
            <section
              className={`${styles.authState} auth-theme-surface auth-theme-card`}
              lang={english ? 'en' : 'ar'}
              dir={english ? 'ltr' : 'rtl'}
              data-auth-theme={preferences.theme}
              role="alert"
            >
              <AuthPreferenceControls />
              <p>{english ? 'Could not verify your session. Please try again.' : 'تعذّر التحقق من الجلسة، حاول مرة أخرى.'}</p>
              <button type="button" onClick={checkCustomerSession}>{english ? 'Try again' : 'إعادة المحاولة'}</button>
            </section>
          ) : null}
          {logoutError ? <p role="alert">{english ? 'Could not sign out. Please try again.' : 'تعذّر تسجيل الخروج، حاول مرة أخرى.'}</p> : null}
        </main>
        <Footer onNavigate={handleNavigate} />
      </div>
      <ChatbotFab
        open={chatbotOpen}
        onToggle={handleToggleChatbot}
        hidden={
          mobileNavOpen ||
          activePage === 'checkout' ||
          activePage === 'confirmation'
        }
      />
      <ChatbotDrawer
        open={chatbotOpen}
        onClose={handleCloseChatbot}
        onNavigate={handleNavigate}
      />
    </>
  );
}
