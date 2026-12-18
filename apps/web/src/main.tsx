import { Account } from './account';
import { createRoot } from 'react-dom/client';
import { createRootRoute, createRoute, createRouter, RouterProvider } from '@tanstack/react-router';
import '@fontsource-variable/inter';
import './style.css';
import { Preferences } from './preferences';

const rootRoute = createRootRoute();
const index = createRoute({ getParentRoute: () => rootRoute, path: '/', component: Account });
const router = createRouter({
  routeTree: rootRoute.addChildren([
    index,
    createRoute({ getParentRoute: () => rootRoute, path: '/preferences', component: Preferences }),
  ]),
});
const container = document.getElementById('root');
if (container) createRoot(container).render(<RouterProvider router={router} />);
