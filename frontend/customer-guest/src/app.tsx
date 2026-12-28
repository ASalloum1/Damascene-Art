import { createBrowserRouter, Navigate, RouterProvider, useParams } from 'react-router';
import { PageFailure } from './edges/PageFailure';
import { PageOpening } from './edges/PageOpening';
import { LangProvider } from './lib/lang';
import { SessionProvider } from './lib/session';
import { Home } from './pages/Home';
import { Frame } from './parts/Frame';
import { GuestOnly } from './parts/Private';
import { ToastProvider } from './parts/Toasts';

const OldOrder = () => <Navigate to={`/orders/${useParams().id}`} replace />;

// The first screen is in the first file. Every other page arrives when it is asked for.
const router = createBrowserRouter([
  { HydrateFallback: PageOpening, errorElement: <PageFailure bare />, children: [{ path: '/staff/login', lazy: async () => ({ Component: (await import('./pages/StaffLogin')).StaffLogin }) }] },
  {
    element: <Frame />,
    HydrateFallback: PageOpening,
    errorElement: <PageFailure bare />,
    // A page that does not arrive keeps the site around it only through a route of its own, without `lazy`.
    children: [{ errorElement: <PageFailure />, children: [
      { path: '/', element: <Home /> },
      { path: '/shop', lazy: async () => ({ Component: (await import('./pages/Shop')).Shop }) },
      { path: '/products/:id', lazy: async () => ({ Component: (await import('./pages/PiecePage')).PiecePage }) },
      { path: '/search', lazy: async () => ({ Component: (await import('./seek/Search')).Search }) },
      { path: '/visual-search', lazy: async () => ({ Component: (await import('./seek/PhotoSearch')).PhotoSearch }) },
      { path: '/categories', lazy: async () => ({ Component: (await import('./seek/Kinds')).Kinds }) },
      { path: '/categories/:id', lazy: async () => ({ Component: (await import('./seek/Kinds')).Kind }) },
      { path: '/contact', lazy: async () => ({ Component: (await import('./talk/Contact')).Contact }) },
      { path: '/about', lazy: async () => ({ Component: (await import('./about/About')).About }) },
      { path: '/branches', lazy: async () => ({ Component: (await import('./visit/Branches')).Branches }) },
      { path: '/faq', lazy: async () => ({ Component: (await import('./read/Faq')).Faq }) },
      { path: '/privacy', lazy: async () => ({ Component: (await import('./read/Privacy')).Privacy }) },
      { path: '/return-policy', lazy: async () => ({ Component: (await import('./read/ReturnPolicy')).ReturnPolicy }) },

      { path: '/login/google', lazy: async () => ({ Component: (await import('./enter/GoogleReturn')).GoogleReturn }) },
      { path: '/check-email', lazy: async () => ({ Component: (await import('./enter/CheckEmail')).CheckEmail }) },
      { path: '/activate', lazy: async () => ({ Component: (await import('./enter/Activate')).Activate }) },
      { path: '/forgot-password', lazy: async () => ({ Component: (await import('./enter/ForgotPassword')).ForgotPassword }) },
      { path: '/reset-password', lazy: async () => ({ Component: (await import('./enter/ResetPassword')).ResetPassword }) },
      { path: '/confirm-email', lazy: async () => ({ Component: (await import('./enter/ConfirmEmail')).ConfirmEmail }) },
      {
        element: <GuestOnly />,
        children: [
          { path: '/login', lazy: async () => ({ Component: (await import('./sign-in/Login')).Login }) },
          { path: '/register', lazy: async () => ({ Component: (await import('./enter/Register')).Register }) },
        ],
      },
      // These say themselves why a guest has to sign in.
      { path: '/cart', lazy: async () => ({ Component: (await import('./pages/CartGate')).Gate }), children: [{ index: true, lazy: async () => ({ Component: (await import('./pages/CartPage')).CartPage }) }] },
      { path: '/account', lazy: async () => ({ Component: (await import('./home/Gate')).AccountGate }), children: [{ index: true, lazy: async () => ({ Component: (await import('./home/Account')).Account }) }] },
      { path: '/addresses', lazy: async () => ({ Component: (await import('./home/Gate')).AddressesGate }), children: [{ index: true, lazy: async () => ({ Component: (await import('./home/Addresses')).Addresses }) }] },
      { path: '/wishlist', lazy: async () => ({ Component: (await import('./saved/Gate')).Gate }), children: [{ index: true, lazy: async () => ({ Component: (await import('./saved/Saved')).Saved }) }] },
      { path: '/reviews', lazy: async () => ({ Component: (await import('./said/Gate')).Gate }), children: [{ index: true, lazy: async () => ({ Component: (await import('./said/MyReviews')).MyReviews }) }] },
      { path: '/checkout', lazy: async () => ({ Component: (await import('./buy/Gate')).CheckoutGate }), children: [{ index: true, lazy: async () => ({ Component: (await import('./buy/Checkout')).Checkout }) }] },
      { path: '/confirmation', lazy: async () => ({ Component: (await import('./buy/Gate')).PlacedGate }), children: [{ index: true, lazy: async () => ({ Component: (await import('./buy/Placed')).Placed }) }] },
      {
        path: '/orders', lazy: async () => ({ Component: (await import('./my-orders/Gate')).Gate }),
        children: [undefined, ':id'].map((path) => ({ ...(path ? { path } : { index: true as const }), lazy: async () => ({ Component: (await import('./my-orders/MyOrders')).MyOrders }) })),
      },
      { path: '/custom-order', lazy: async () => ({ Component: (await import('./wish/Gate')).Gate }), children: [{ index: true, lazy: async () => ({ Component: (await import('./wish/CustomOrder')).CustomOrder }) }] },
      { path: '/repair', lazy: async () => ({ Component: (await import('./repair/Gate')).Gate }), children: [{ index: true, lazy: async () => ({ Component: (await import('./repair/Repair')).Repair }) }, { path: ':id', lazy: async () => ({ Component: (await import('./repair/One')).One }) }, { path: 'sent/:request', lazy: async () => ({ Component: (await import('./repair/SentPage')).SentPage }) }] },
      { path: '/scene-editor', lazy: async () => ({ Component: (await import('./in-room/Gate')).Gate }), children: [{ index: true, lazy: async () => ({ Component: (await import('./in-room/InRoom')).InRoom }) }] },
      // Addresses of pages that were here before.
      { path: '/tracking', element: <Navigate to="/orders" replace /> },
      { path: '/tracking/:id', element: <OldOrder /> },
      { path: '*', lazy: async () => ({ Component: (await import('./edges/NotFound')).NotFound }) },
    ] }],
  },
]);

export const App = () => <LangProvider><ToastProvider><SessionProvider><RouterProvider router={router} /></SessionProvider></ToastProvider></LangProvider>;
