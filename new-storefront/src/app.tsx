import { createBrowserRouter, RouterProvider } from 'react-router';
import { LangProvider } from './lib/lang';
import { SessionProvider } from './lib/session';
import { Home } from './pages/Home';
import { Frame } from './parts/Frame';

const router = createBrowserRouter([
  {
    element: <Frame />,
    children: [
      { path: '/', element: <Home /> },
    ],
  },
]);

export const App = () => <LangProvider><SessionProvider><RouterProvider router={router} /></SessionProvider></LangProvider>;
