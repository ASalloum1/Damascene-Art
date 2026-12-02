import { lazy, Suspense, useState, useEffect, useTransition, useCallback, useRef } from 'react';
import { ApiProvider } from './context/ApiProvider.jsx';
import { CustomerPrivateVisibilityContext } from './context/customerPrivateVisibilityContext.js';
import { API_CONFIG } from './config/api.config.js';
import { useApi } from './context/apiContext.js';
import { checkCustomerSession, clearCustomer, confirmCustomer, customerFetch, customerSessionSnapshot, notifyCustomerChange } from './api/customerAuth.js';
import { disconnectCustomerEcho } from './utils/customerEcho.js';
import { AuthPreferenceControls, AuthPreferencesProvider } from '../../shared/AuthPreferences.jsx';
import { useAuthPreferences } from '../../shared/authPreferencesContext.js';
import { Navbar } from './components/Navbar.jsx';
import { Footer } from './components/Footer.jsx';
const HomePage = lazy(() => import('./pages/HomePage.jsx'));
const ShopPage = lazy(() => import('./pages/ShopPage.jsx'));
const AboutPage = lazy(() => import('./pages/AboutPage.jsx'));
const ContactPage = lazy(() => import('./pages/ContactPage.jsx'));
const ProductPage = lazy(() => import('./pages/ProductPage.jsx'));
const CartPage = lazy(() => import('./pages/CartPage.jsx'));
const CheckoutPage = lazy(() => import('./pages/CheckoutPage.jsx'));
const ConfirmationPage = lazy(() => import('./pages/ConfirmationPage.jsx'));
const LoginPage = lazy(() => import('./pages/LoginPage.jsx'));
const StaffLoginForm = lazy(() => import('../../shared/StaffLoginForm.jsx'));
const RegisterPage = lazy(() => import('./pages/RegisterPage.jsx'));
const AccountPage = lazy(() => import('./pages/AccountPage.jsx'));
const AddressesPage = lazy(() => import('./pages/AddressesPage.jsx'));
const MyOrdersPage = lazy(() => import('./pages/MyOrdersPage.jsx'));
const MyReviewsPage = lazy(() => import('./pages/MyReviewsPage.jsx'));
const CategoryPage = lazy(() => import('./pages/CategoryPage.jsx'));
const SearchPage = lazy(() => import('./pages/SearchPage.jsx'));
const WishlistPage = lazy(() => import('./pages/WishlistPage.jsx'));
const TrackingPage = lazy(() => import('./pages/TrackingPage.jsx'));
const CustomOrderPage = lazy(() => import('./pages/CustomOrderPage.jsx'));
const FAQPage = lazy(() => import('./pages/FAQPage.jsx'));
const PrivacyPage = lazy(() => import('./pages/PrivacyPage.jsx'));
const ReturnPolicyPage = lazy(() => import('./pages/ReturnPolicyPage.jsx'));
const NotFoundPage = lazy(() => import('./pages/NotFoundPage.jsx'));
const VisualSearchPage = lazy(() => import('./pages/VisualSearchPage.jsx'));
const SceneEditorPage = lazy(() => import('./pages/SceneEditor/SceneEditorPage.jsx'));
import { ChatbotFab } from './components/ChatbotFab.jsx';
const ChatbotDrawer = lazy(() => import('./components/chatbot/ChatbotDrawer.jsx').then(({ ChatbotDrawer }) => ({ default: ChatbotDrawer })));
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
  return (
    <AuthPreferencesProvider scope="staff">
      <StaffLoginContent {...props} />
    </AuthPreferencesProvider>
  );
}

function StaffLoginContent(props) {
  const { preferences } = useAuthPreferences();
  return (
    <Suspense fallback={<PageFallback english={preferences.language === 'en'} />}>
      <StaffLoginForm {...props} />
    </Suspense>
  );
}

function PageFallback({ english }) {
  return <p role="status" aria-live="polite">{english ? 'Loading page…' : 'جارٍ تحميل الصفحة…'}</p>;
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
  const [chatbotInitialized, setChatbotInitialized] = useState(false);
  const handleToggleChatbot = useCallback(() => {
    setChatbotInitialized(true);
    setChatbotOpen((v) => !v);
  }, []);
  const handleCloseChatbot = useCallback(() => setChatbotOpen(false), []);
  const isLoggedIn = Boolean(session.user);
  const [logoutError, setLogoutError] = useState('');
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const logoutInFlight = useRef(false);
  const cartCountRequestRef = useRef(null);
  const [loginRedirectInfo, setLoginRedirectInfo] = useState(null);

  // Number of items in the customer's in-progress cart, for the navbar badge.
  const refreshCartCount = useCallback(async () => {
    cartCountRequestRef.current?.abort();
    cartCountRequestRef.current = null;
    if (!isLoggedIn || session.status !== 'ready') {
      setCartCount(0);
      return;
    }
    const controller = new AbortController();
    const requestedGeneration = session.generation;
    const requestedCustomerId = session.user.id;
    cartCountRequestRef.current = controller;
    try {
      const response = await customerFetch('/api/customers/cart-summary', {
        headers: { 'X-Portal-Activity': 'passive' },
        signal: controller.signal,
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const data = await response.json();
      const currentSession = customerSessionSnapshot();
      if (controller.signal.aborted
        || currentSession.status !== 'ready'
        || currentSession.generation !== requestedGeneration
        || currentSession.user?.id !== requestedCustomerId) return;
      setCartCount(Number(data?.data?.items_count) || 0);
    } catch (err) {
      if (controller.signal.aborted) return;
      console.error('refreshCartCount: cart summary request failed', err);
      const currentSession = customerSessionSnapshot();
      if (currentSession.status === 'ready'
        && currentSession.generation === requestedGeneration
        && currentSession.user?.id === requestedCustomerId) setCartCount(0);
    } finally {
      if (cartCountRequestRef.current === controller) cartCountRequestRef.current = null;
    }
  }, [isLoggedIn, session.generation, session.status, session.user?.id]);

  useEffect(() => {
    void refreshCartCount();
    return () => cartCountRequestRef.current?.abort();
  }, [refreshCartCount]);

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
      disconnectCustomerEcho();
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
                <Suspense fallback={<PageFallback english={english} />}>
                  <ActivePage
                    onNavigate={handleNavigate}
                    onLogout={handleLogout}
                    onCartChange={refreshCartCount}
                    params={pageParams}
                  />
                </Suspense>
              </div>
            </CustomerPrivateVisibilityContext.Provider>
          ) : !waiting && !unavailable ? shownPage === 'login' ? (
            <Suspense fallback={<PageFallback english={english} />}>
              <LoginPage
                onNavigate={handleNavigate}
                onLoginSuccess={handleLoginSuccess}
                requiredFor={loginRedirectInfo?.intendedPage ?? (AUTH_REQUIRED_PAGES.has(activePage) ? activePage : null)}
              />
            </Suspense>
          ) : (
            <Suspense fallback={<PageFallback english={english} />}>
              <ActivePage
                onNavigate={handleNavigate}
                onLogout={handleLogout}
                onCartChange={refreshCartCount}
                params={pageParams}
              />
            </Suspense>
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
      {chatbotInitialized ? (
        <Suspense fallback={chatbotOpen ? <PageFallback english={english} /> : null}>
          <ChatbotDrawer
            open={chatbotOpen}
            onClose={handleCloseChatbot}
            onNavigate={handleNavigate}
          />
        </Suspense>
      ) : null}
    </>
  );
}
