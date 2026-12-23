import { lazy, Suspense, useState, useEffect, useTransition, useCallback, useRef } from 'react';
import { ApiProvider } from './context/ApiProvider.jsx';
import { CustomerPrivatePage } from './context/CustomerPrivatePage.jsx';
import { API_CONFIG } from './config/api.config.js';
import { useApi } from './context/apiContext.js';
import { checkCustomerSession, clearCustomer, confirmCustomer, customerFetch, customerSessionSnapshot, notifyCustomerChange } from './api/customerAuth.js';
import { takeGooglePicture } from './api/googlePicture.js';
import { disconnectCustomerEcho } from './utils/customerEcho.js';
import { AuthPreferencesProvider } from '../../shared/AuthPreferences.jsx';
import { useAuthPreferences } from '../../shared/authPreferencesContext.js';
import { useToast } from './components/toastContext.js';
import { loadSignInOptions } from './pages/customerAccount/login/signInOptions.js';
import { HeaderB } from './components/header/HeaderB.jsx';
import { Footer } from './components/Footer.jsx';
import {
  AUTH_REQUIRED_PAGES,
  GUEST_ONLY_PAGES,
  SIGN_IN_PAGES,
  buildStorefrontUrl,
  formatStorefrontTitle,
  getActiveNavId,
  legacyStorefrontRedirect,
  parseStorefrontLocation,
  resolveHistoryAction,
} from './router/storefrontRoutes.js';
import { returnToPlace } from './router/scrollPlaces.js';
const HomePage = lazy(() => import('./pages/HomePage.jsx'));
const ShopPage = lazy(() => import('./pages/ShopPage.jsx'));
const AboutPage = lazy(() => import('./pages/AboutPage.jsx'));
const ContactPage = lazy(() => import('./pages/ContactPage.jsx'));
const Branches = lazy(() => import('./pages/Branches.jsx'));
const ProductPage = lazy(() => import('./pages/ProductPage.jsx'));
const CartPage = lazy(() => import('./pages/CartPage.jsx'));
const CheckoutPage = lazy(() => import('./pages/CheckoutPage.jsx'));
const ConfirmationPage = lazy(() => import('./pages/ConfirmationPage.jsx'));
const LoginPage = lazy(() => import('./pages/LoginPage.jsx'));
const GoogleSignInPage = lazy(() => import('./pages/GoogleSignInPage.jsx'));
const StaffLoginForm = lazy(() => import('../../shared/StaffLoginForm.jsx'));
const StoreFeedbackPrompt = lazy(() => import('./components/reviews/StoreRating.jsx')
  .then((module) => ({ default: module.StoreFeedbackPrompt })));
// The store rating prompt never interrupts an order in progress, and stays off
// product pages, where it would cover the review form (owner, #96), and off every page
// with a form to fill, where it covers a third of a phone (#179).
const STORE_PROMPT_HIDDEN_PAGES = new Set([
  'cart', 'checkout', 'confirmation', 'product', 'custom', 'scene-editor', 'contact', 'addresses',
]);
const RegisterPage = lazy(() => import('./pages/RegisterPage.jsx'));
const CheckEmailPage = lazy(() => import('./pages/CheckEmailPage.jsx'));
const ActivatePage = lazy(() => import('./pages/ActivatePage.jsx'));
const ForgotPasswordPage = lazy(() => import('./pages/ForgotPasswordPage.jsx'));
const ResetPasswordPage = lazy(() => import('./pages/ResetPasswordPage.jsx'));
const ConfirmEmailPage = lazy(() => import('./pages/ConfirmEmailPage.jsx'));
const AccountPage = lazy(() => import('./pages/AccountPage.jsx'));
const AddressesPage = lazy(() => import('./pages/AddressesPage.jsx'));
const MyOrdersPage = lazy(() => import('./pages/MyOrdersPage.jsx'));
const MyReviewsPage = lazy(() => import('./pages/MyReviewsPage.jsx'));
const CategoryPage = lazy(() => import('./pages/CategoryPage.jsx'));
const SearchPage = lazy(() => import('./pages/SearchPage.jsx'));
const WishlistPage = lazy(() => import('./pages/WishlistPage.jsx'));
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
  branches: Branches,
  product: ProductPage,
  cart: CartPage,
  checkout: CheckoutPage,
  confirmation: ConfirmationPage,
  login: LoginPage,
  'google-sign-in': GoogleSignInPage,
  'staff-login': StaffLoginPage,
  register: RegisterPage,
  'check-email': CheckEmailPage,
  activate: ActivatePage,
  'forgot-password': ForgotPasswordPage,
  'reset-password': ResetPasswordPage,
  'confirm-email': ConfirmEmailPage,
  account: AccountPage,
  addresses: AddressesPage,
  category: CategoryPage,
  search: SearchPage,
  visual: VisualSearchPage,
  'scene-editor': SceneEditorPage,
  wishlist: WishlistPage,
  'my-orders': MyOrdersPage,
  'my-reviews': MyReviewsPage,
  custom: CustomOrderPage,
  faq: FAQPage,
  privacy: PrivacyPage,
  return: ReturnPolicyPage,
};

/**
 * The route of the browser's address. A removed page's old address (`/tracking/:id`,
 * #253) is replaced first by its current one, so the address bar and Back show it.
 */
function readBrowserRoute() {
  const redirect = legacyStorefrontRedirect(window.location.pathname);
  if (redirect) {
    window.history.replaceState(window.history.state, '', `${redirect}${window.location.search}${window.location.hash}`);
  }
  return parseStorefrontLocation(window.location.pathname, window.location.search, window.history.state);
}

function currentBrowserUrl() {
  return `${window.location.pathname}${window.location.search}`;
}

function withHash(url, hash) {
  return hash ? `${url}#${encodeURIComponent(hash)}` : url;
}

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
  const { showToast } = useToast();
  useEffect(() => {
    document.title = formatStorefrontTitle('staff-login', { language: preferences.language });
  }, [preferences.language]);
  return (
    <Suspense fallback={<PageFallback english={preferences.language === 'en'} />}>
      <StaffLoginForm {...props} notify={showToast} />
    </Suspense>
  );
}

/** Without scrolling: a plain focus scrolls the page until the sticky header covers its first lines. */
function focusContent() {
  document.getElementById('main-content')?.focus({ preventScroll: true });
}

function PageFallback({ english }) {
  return <p role="status" aria-live="polite">{english ? 'Loading page…' : 'جارٍ تحميل الصفحة…'}</p>;
}

function AppContent() {
  const { session, selectedProductId, setSelectedProductId } = useApi();
  const { preferences } = useAuthPreferences();
  const { showToast } = useToast();
  const english = preferences.language === 'en';
  const [route, setRoute] = useState(readBrowserRoute);
  const [entityTitle, setEntityTitle] = useState('');
  const [isPending, startTransition] = useTransition();
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const closeMobileNav = useCallback(() => setMobileNavOpen(false), []);
  const [chatbotOpen, setChatbotOpen] = useState(false);
  const [chatbotInitialized, setChatbotInitialized] = useState(false);
  const handleToggleChatbot = useCallback(() => {
    setChatbotInitialized(true);
    setChatbotOpen((v) => !v);
  }, []);
  const handleCloseChatbot = useCallback(() => setChatbotOpen(false), []);
  const handleOpenChatbot = useCallback(() => {
    setChatbotInitialized(true);
    setChatbotOpen(true);
  }, []);
  const isLoggedIn = Boolean(session.user);
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const logoutInFlight = useRef(false);
  const cartCountRequestRef = useRef(null);
  // The customer's own, so the number stays while the server is asked again who is signed in.
  const [cart, setCart] = useState({ customerId: null, count: 0 });
  const cartCount = isLoggedIn && cart.customerId === session.user.id ? cart.count : 0;
  // Where sign-in returns to. It is also kept on the history entry of each page on the way there, so
  // a reload (a phone that dropped the tab) still opens the order an email's button asked for (#381).
  // It is a page of this app with its ID, never an address, so no link can point it at another site.
  const [loginRedirectInfo, setLoginRedirectInfo] = useState(
    () => (SIGN_IN_PAGES.has(route.pageId) ? window.history.state?.returnTo ?? null : null),
  );

  // A page whose record is gone (a deleted or inactive category, a hidden product) reports it,
  // and this route then shows the 404 page at its own address; any navigation clears it.
  const [missingRoute, setMissingRoute] = useState(null);
  const handleNotFound = useCallback(() => {
    setEntityTitle('');
    setMissingRoute(route);
  }, [route]);

  const activePage = route.pageId;
  const pageParams = route.params;
  const routeQuery = route.query;

  useEffect(() => {
    if (SIGN_IN_PAGES.has(activePage)) window.history.replaceState({ ...window.history.state, returnTo: loginRedirectInfo }, '');
  }, [activePage, loginRedirectInfo]);

  // Beside the session check, which these pages wait for.
  useEffect(() => {
    if (GUEST_ONLY_PAGES.has(activePage)) void loadSignInOptions();
  }, [activePage]);

  // Keep ApiProvider's selectedProductId synchronized with /products/:productId routes.
  useEffect(() => {
    if (activePage === 'product' && pageParams?.productId) {
      const numericId = Number(pageParams.productId);
      if (Number.isFinite(numericId) && numericId > 0) {
        setSelectedProductId(numericId);
      }
    }
  }, [activePage, pageParams?.productId, setSelectedProductId]);

  // Number of items in the customer's in-progress cart, for the header badge. `emptied`: the cart is
  // known to be empty now, so the old number goes even if the server cannot count again.
  const refreshCartCount = useCallback(async ({ emptied = false } = {}) => {
    cartCountRequestRef.current?.abort();
    cartCountRequestRef.current = null;
    if (!isLoggedIn || session.status !== 'ready') return;
    const controller = new AbortController();
    const requestedGeneration = session.generation;
    const requestedCustomerId = session.user.id;
    cartCountRequestRef.current = controller;
    if (emptied) setCart({ customerId: requestedCustomerId, count: 0 });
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
      setCart({ customerId: requestedCustomerId, count: Number(data?.data?.items_count) || 0 });
    } catch (err) {
      if (controller.signal.aborted) return;
      console.error('refreshCartCount: cart summary request failed', err);
    } finally {
      if (cartCountRequestRef.current === controller) cartCountRequestRef.current = null;
    }
  }, [isLoggedIn, session.generation, session.status, session.user?.id]);

  useEffect(() => {
    void refreshCartCount();
    return () => cartCountRequestRef.current?.abort();
  }, [refreshCartCount]);

  const pictureWaiting = session.status === 'ready' && Boolean(session.user?.google_picture_waiting);
  useEffect(() => {
    if (!pictureWaiting) return undefined;
    // The page that sign-in opened loads its own data first.
    const timer = setTimeout(takeGooglePicture, 1000);
    return () => clearTimeout(timer);
  }, [pictureWaiting]);

  const detailKey = `${activePage}:${pageParams?.productId ?? ''}:${pageParams?.categoryId ?? ''}:${pageParams?.orderId ?? ''}`;

  // How `route` was reached, 'link' or 'history'; null when the page only changed its own address.
  const arrival = useRef(null);
  const openedDetail = useRef(null);
  const stopReturning = useRef(null);
  useEffect(() => {
    const reached = arrival.current;
    const newPage = openedDetail.current !== detailKey;
    arrival.current = null;
    openedDetail.current = detailKey;
    if (!reached && !newPage) return;
    stopReturning.current?.();
    stopReturning.current = null;
    if (reached === 'history') stopReturning.current = returnToPlace();
    else window.scrollTo({ top: 0, behavior: 'instant' });
    if (newPage) focusContent();
  }, [route, detailKey]);

  useEffect(() => {
    const onPopState = () => {
      const next = readBrowserRoute();
      setEntityTitle('');
      setMobileNavOpen(false);
      setChatbotOpen(false);
      // The steps of a form on one address (useStepHistory) keep their own place.
      if (window.history.state?.formStep === undefined) arrival.current = 'history';
      setRoute(next);
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  useEffect(() => {
    if (session.status !== 'ready') return;
    if (session.user && GUEST_ONLY_PAGES.has(activePage)) {
      const destPage = loginRedirectInfo?.intendedPage ?? 'account';
      const destParams = loginRedirectInfo?.intendedParams ?? null;
      const targetUrl = withHash(buildStorefrontUrl(destPage, destParams), loginRedirectInfo?.hash);
      if (currentBrowserUrl() !== targetUrl) {
        window.history.replaceState(null, '', targetUrl);
      }
      const parsed = new URL(targetUrl, window.location.origin);
      setLoginRedirectInfo(null);
      setEntityTitle('');
      setRoute(parseStorefrontLocation(parsed.pathname, parsed.search, null));
      return;
    }
    if (!session.user && AUTH_REQUIRED_PAGES.has(activePage)) {
      setLoginRedirectInfo({ intendedPage: activePage, intendedParams: pageParams });
      const loginUrl = buildStorefrontUrl('login');
      if (currentBrowserUrl() !== loginUrl) {
        window.history.replaceState(null, '', loginUrl);
      }
      setEntityTitle('');
      setRoute({ pageId: 'login', params: null, query: {} });
    }
  }, [activePage, loginRedirectInfo, pageParams, session.status, session.user]);

  const handleReplaceUrl = useCallback((nextUrl, nextState = null) => {
    const safeUrl = nextUrl || '/';
    if (currentBrowserUrl() !== safeUrl) {
      window.history.replaceState(nextState, '', safeUrl);
    }
    const parsed = new URL(safeUrl, window.location.origin);
    setRoute(parseStorefrontLocation(parsed.pathname, parsed.search, nextState));
  }, []);

  const handleNavigate = useCallback((pageId, params = null, options = null) => {
    const normalizedParams = pageId === 'product' && !params?.productId && selectedProductId
      ? { ...(params || {}), productId: String(selectedProductId) }
      : params;

    setMobileNavOpen(false);
    setChatbotOpen(false);
    arrival.current = 'link';

    if (AUTH_REQUIRED_PAGES.has(pageId) && session.status === 'ready' && !isLoggedIn) {
      setLoginRedirectInfo({ intendedPage: pageId, intendedParams: normalizedParams });
      const loginUrl = buildStorefrontUrl('login');
      const action = resolveHistoryAction({
        fromUrl: currentBrowserUrl(),
        toUrl: loginUrl,
        fromPage: activePage,
        toPage: 'login',
        replace: Boolean(options?.replace),
      });
      if (action === 'push') window.history.pushState(null, '', loginUrl);
      else if (action === 'replace') window.history.replaceState(null, '', loginUrl);
      setEntityTitle('');
      startTransition(() => setRoute({ pageId: 'login', params: null, query: {} }));
      return;
    }

    let targetPage = pageId;
    let targetParams = normalizedParams;
    let forceReplace = Boolean(options?.replace);

    if (GUEST_ONLY_PAGES.has(targetPage) && isLoggedIn) {
      targetPage = 'account';
      targetParams = null;
      forceReplace = true;
    }

    if (!SIGN_IN_PAGES.has(targetPage) && loginRedirectInfo) {
      setLoginRedirectInfo(null);
    }
    // A page that offers sign-in for one of its own actions (the product page's
    // review form) asks to come back to it, at that part of the page.
    if (targetPage === 'login' && options?.returnTo) {
      setLoginRedirectInfo({
        intendedPage: options.returnTo.pageId,
        intendedParams: options.returnTo.params ?? null,
        hash: options.returnTo.hash ?? null,
      });
    }

    // A link to the form that is open: it stays on its step, and its steps in the browser's history stay
    // the last ones (useStepHistory).
    if (targetPage === activePage && !targetParams && window.history.state?.formStep !== undefined) {
      setRoute((open) => ({ ...open }));
      return;
    }

    // `options.hash` opens the page at one of its parts, such as the product page's own review.
    const targetUrl = withHash(buildStorefrontUrl(targetPage, targetParams), options?.hash);
    const historyState = targetPage === 'confirmation' && targetParams?.order
      ? { order: targetParams.order }
      : targetPage === 'category' && targetParams?.categoryName
        ? { categoryName: targetParams.categoryName }
        : targetPage === 'check-email' && targetParams?.email
          ? { email: targetParams.email }
          : null;

    const action = resolveHistoryAction({
      fromUrl: currentBrowserUrl(),
      toUrl: targetUrl,
      fromPage: activePage,
      toPage: targetPage,
      replace: forceReplace,
    });

    if (action === 'push') {
      window.history.pushState(historyState, '', targetUrl);
    } else if (action === 'replace') {
      window.history.replaceState(historyState, '', targetUrl);
    }

    const parsed = new URL(targetUrl, window.location.origin);
    const nextRoute = parseStorefrontLocation(parsed.pathname, parsed.search, historyState);
    if (targetPage === 'confirmation' && targetParams?.order) {
      nextRoute.params = { ...(nextRoute.params || {}), order: targetParams.order };
    }
    if (targetPage === 'category' && targetParams?.categoryName) {
      nextRoute.params = { ...(nextRoute.params || {}), categoryName: targetParams.categoryName };
    }

    setEntityTitle('');
    startTransition(() => setRoute(nextRoute));
  }, [activePage, isLoggedIn, loginRedirectInfo, selectedProductId, session.status]);

  const handleLoginSuccess = useCallback((user) => {
    const destPage = loginRedirectInfo?.intendedPage
      ?? (AUTH_REQUIRED_PAGES.has(activePage) ? activePage : 'account');
    const destParams = loginRedirectInfo?.intendedParams
      ?? (AUTH_REQUIRED_PAGES.has(activePage) ? pageParams : null);
    const targetUrl = withHash(buildStorefrontUrl(destPage, destParams), loginRedirectInfo?.hash);
    window.history.replaceState(null, '', targetUrl);
    const parsed = new URL(targetUrl, window.location.origin);
    setLoginRedirectInfo(null);
    setEntityTitle('');
    setRoute(parseStorefrontLocation(parsed.pathname, parsed.search, null));
    confirmCustomer(user);
    notifyCustomerChange();
  }, [activePage, loginRedirectInfo, pageParams]);

  const handleLogout = useCallback(async () => {
    if (logoutInFlight.current) return;
    logoutInFlight.current = true;
    setIsLoggingOut(true);
    try {
      const response = await customerFetch('/api/customers/logout', { method: 'POST' });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      disconnectCustomerEcho();
      clearCustomer();
      notifyCustomerChange();
      setLoginRedirectInfo(null);
      setMobileNavOpen(false);
      setChatbotOpen(false);
      setEntityTitle('');
      window.history.replaceState(null, '', '/');
      setRoute({ pageId: 'home', params: null, query: {} });
    } catch {
      showToast({
        type: 'error',
        message: english ? 'Could not sign out. Try again.' : 'تعذّر تسجيل الخروج، أعد المحاولة.',
        lang: preferences.language,
        dismissLabel: english ? 'Close' : undefined,
      });
    } finally {
      logoutInFlight.current = false;
      setIsLoggingOut(false);
    }
  }, [english, preferences.language, showToast]);

  const guarded = AUTH_REQUIRED_PAGES.has(activePage) || GUEST_ONLY_PAGES.has(activePage);
  const waiting = guarded && session.status === 'checking';
  const unavailable = guarded && session.status === 'unavailable';
  const shownPage = missingRoute === route ? 'not-found'
    : isLoggedIn && GUEST_ONLY_PAGES.has(activePage) ? 'account'
    : !isLoggedIn && AUTH_REQUIRED_PAGES.has(activePage) ? 'login' : activePage;
  const ActivePage = pages[shownPage] ?? NotFoundPage;
  const privatePage = isLoggedIn && AUTH_REQUIRED_PAGES.has(shownPage);
  const privateContentHidden = privatePage && session.status !== 'ready';
  const customerIdentity = session.user?.id == null ? 'verified-customer' : String(session.user.id);
  const activeNavId = getActiveNavId(shownPage);
  const hideCustomerChrome = shownPage === 'staff-login';

  useEffect(() => {
    if (shownPage === 'staff-login') return;
    document.title = formatStorefrontTitle(shownPage, {
      language: preferences.language,
      entityTitle,
    });
  }, [shownPage, preferences.language, entityTitle]);

  return (
    <>
      {/* The staff sign-in page follows the staff language and theme, which may differ from the customer's. */}
      {!hideCustomerChrome ? (
        <a
          href="#main-content"
          className="skip-link"
          onClick={(event) => {
            // The address stays the page's own: another one would open the page again, without its title or its order.
            event.preventDefault();
            window.scrollTo({ top: 0, behavior: 'instant' });
            focusContent();
          }}
        >
          {english ? 'Skip to content' : 'انتقل إلى المحتوى'}
        </a>
      ) : null}
      <div
        className={hideCustomerChrome ? styles.bareLayout : ActivePage === NotFoundPage ? `${styles.layout} auth-theme-surface` : styles.layout}
        data-auth-theme={hideCustomerChrome ? undefined : preferences.theme}
      >
        {isPending ? (
          <div className="top-progress" aria-hidden="true" />
        ) : null}
        {!hideCustomerChrome ? (
          <HeaderB
            user={session.user}
            activePage={activeNavId}
            onNavigate={handleNavigate}
            cartCount={cartCount}
            isLoggedIn={isLoggedIn}
            onLogout={handleLogout}
            isLoggingOut={isLoggingOut}
            mobileMenuOpen={mobileNavOpen}
            onMobileMenuOpen={() => setMobileNavOpen(true)}
            onMobileMenuClose={closeMobileNav}
          />
        ) : null}
        <main
          id="main-content"
          className={styles.content}
          tabIndex={-1}
          aria-label={hideCustomerChrome ? undefined : english ? 'Page content' : 'محتوى الصفحة'}
        >
          {privatePage ? (
            <CustomerPrivatePage key={customerIdentity} hidden={privateContentHidden} pageKey={detailKey}>
              <Suspense fallback={<PageFallback english={english} />}>
                <ActivePage
                  onNavigate={handleNavigate}
                  onReplaceUrl={handleReplaceUrl}
                  onTitleChange={setEntityTitle}
                  onLogout={handleLogout}
                  onCartChange={refreshCartCount}
                  params={pageParams}
                  routeQuery={routeQuery}
                />
              </Suspense>
            </CustomerPrivatePage>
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
                onLoginSuccess={handleLoginSuccess}
                onOpenChatbot={handleOpenChatbot}
                onNotFound={handleNotFound}
                onReplaceUrl={handleReplaceUrl}
                onTitleChange={setEntityTitle}
                onLogout={handleLogout}
                onCartChange={refreshCartCount}
                params={pageParams}
                routeQuery={routeQuery}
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
              <p>{english ? 'Checking your session…' : 'جارٍ التحقق من الجلسة…'}</p>
            </section>
          ) : unavailable ? (
            <section
              className={`${styles.authState} auth-theme-surface auth-theme-card`}
              lang={english ? 'en' : 'ar'}
              dir={english ? 'ltr' : 'rtl'}
              data-auth-theme={preferences.theme}
              role="alert"
            >
              <p>{english ? 'Could not verify your session. Try again.' : 'تعذّر التحقق من الجلسة، أعد المحاولة.'}</p>
              <button type="button" onClick={checkCustomerSession}>{english ? 'Try again' : 'إعادة المحاولة'}</button>
            </section>
          ) : null}
        </main>
        {!hideCustomerChrome ? <Footer onNavigate={handleNavigate} /> : null}
      </div>
      {isLoggedIn ? (
        <Suspense fallback={null}>
          <StoreFeedbackPrompt hidden={hideCustomerChrome || STORE_PROMPT_HIDDEN_PAGES.has(shownPage) || mobileNavOpen || chatbotOpen} />
        </Suspense>
      ) : null}
      <ChatbotFab
        english={english}
        open={chatbotOpen}
        onToggle={handleToggleChatbot}
        hidden={
          hideCustomerChrome ||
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
