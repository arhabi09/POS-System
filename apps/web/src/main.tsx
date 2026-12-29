import { observeFaults } from '@pos/ui-web';
import { KitchenPage } from './fnb/Kitchen';
import { BooksPage } from './books/Books';
import { PurchasesPage } from './purchasing/Purchases';
import { CashPage } from './cash/Cash';
import { CustomersPage } from './customers/Customers';
import { createRoot } from 'react-dom/client';
import {
  Navigate,
  Outlet,
  RouterProvider,
  createRootRoute,
  createRoute,
  createRouter,
} from '@tanstack/react-router';
import '@fontsource-variable/inter';
import './style.css';
import { ThemeStyles } from '@pos/ui-web';
import { AppProvider, useApp } from './app/session';
import { Shell } from './app/Shell';
import { NAV } from './app/nav';
import { CatalogPage, ComingSoon, InventoryPage, SettingsPage, TeamPage } from './app/pages';
import { Activity } from './app/Activity';
import { Subscription } from './billing/Subscription';
import { Executive, Reports } from './reports/Reports';
import { SalesPage } from './sales/Sales';
import { OrderPage } from './sales/Detail';
import { DevicesPage } from './devices/Devices';
import { ChooseBusiness, Invite, Register, RETURN_TO, SignIn, Verify } from './auth/pages';
import { ForgotPassword } from './auth/recovery';
import { Wizard } from './onboarding/Wizard';

function Root() {
  return (
    <AppProvider>
      <ThemeStyles />
      <Gate />
    </AppProvider>
  );
}
/** Tunggu sesi dipulihkan dari cookie sebelum memutuskan rute. */
function Gate() {
  const { restoring } = useApp();
  if (restoring) return null;
  return <Outlet />;
}
/** Halaman dashboard: wajib masuk dan punya usaha aktif. */
function Dashboard() {
  const { session } = useApp();
  if (!session) {
    sessionStorage.setItem(RETURN_TO, location.pathname + location.search);
    return <Navigate to="/masuk" />;
  }
  if (!session.active) return <Navigate to="/onboarding" />;
  return (
    <Shell>
      <Outlet />
    </Shell>
  );
}

const root = createRootRoute({ component: Root });
const dashboard = createRoute({
  getParentRoute: () => root,
  id: 'dashboard',
  component: Dashboard,
});
const page = (path: string, component: () => React.ReactNode) =>
  createRoute({ getParentRoute: () => dashboard, path, component });
const soon = NAV.filter((n) => n.module).map((n) =>
  page(n.path, () => <ComingSoon menu={n.key} />),
);
const router = createRouter({
  routeTree: root.addChildren([
    createRoute({ getParentRoute: () => root, path: '/masuk', component: SignIn }),
    createRoute({ getParentRoute: () => root, path: '/lupa-sandi', component: ForgotPassword }),
    createRoute({ getParentRoute: () => root, path: '/daftar', component: Register }),
    createRoute({ getParentRoute: () => root, path: '/verifikasi', component: Verify }),
    createRoute({ getParentRoute: () => root, path: '/pilih-usaha', component: ChooseBusiness }),
    createRoute({ getParentRoute: () => root, path: '/undangan', component: Invite }),
    createRoute({ getParentRoute: () => root, path: '/onboarding', component: Wizard }),
    // Tautan lama tetap berfungsi.
    createRoute({
      getParentRoute: () => root,
      path: '/preferences',
      component: () => <Navigate to="/pengaturan" />,
    }),
    dashboard.addChildren([
      page('/', Executive),
      page('/audit', Activity),
      page('/langganan', Subscription),
      page('/laporan', () => <Reports />),
      page('/penjualan', SalesPage),
      page('/penjualan/$id', OrderPage),
      page('/katalog', CatalogPage),
      page('/persediaan', InventoryPage),
      page('/pembelian', PurchasesPage),
      page('/pelanggan', CustomersPage),
      page('/kas', CashPage),
      page('/pembukuan', BooksPage),
      page('/fnb', KitchenPage),
      page('/perangkat', DevicesPage),
      page('/staf', TeamPage),
      page('/pengaturan', SettingsPage),
      ...soon,
    ]),
  ]),
});
declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router;
  }
}
const container = document.getElementById('root');
if (container)
  createRoot(container, observeFaults('web')).render(<RouterProvider router={router} />);
