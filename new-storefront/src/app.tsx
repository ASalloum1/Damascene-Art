import { createBrowserRouter, RouterProvider } from 'react-router';
import { LangProvider } from './lib/lang';
import { SessionProvider } from './lib/session';
import { Home } from './pages/Home';
import { Frame } from './parts/Frame';

// The first screen is in the first file. Every other page arrives when it is asked for.
const router = createBrowserRouter([
  {
    element: <Frame />,
    HydrateFallback: () => null,
    children: [
      { path: '/', element: <Home /> },
      { path: '/shop', lazy: async () => ({ Component: (await import('./pages/Shop')).Shop }) },
      { path: '/piece/:id', lazy: async () => ({ Component: (await import('./pages/PiecePage')).PiecePage }) },
      { path: '/cart', lazy: async () => ({ Component: (await import('./pages/CartPage')).CartPage }) },
      { path: '/sign-in', lazy: async () => ({ Component: (await import('./pages/SignIn')).SignIn }) },
      { path: '*', lazy: async () => ({ Component: (await import('./pages/NotBuilt')).NotBuilt }) },
    ],
  },
]);

export const App = () => <LangProvider><SessionProvider><RouterProvider router={router} /></SessionProvider></LangProvider>;
