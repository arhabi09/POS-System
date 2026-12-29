import { observeFaults } from '@pos/ui-web';
import type { ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import {
  Link,
  Outlet,
  RouterProvider,
  createRootRoute,
  createRoute,
  createRouter,
  useParams,
  useSearch,
} from '@tanstack/react-router';
import '@fontsource-variable/inter';
import './style.css';
import { platformDevice, shopStates, type PlatformDevice, type PlatformShop } from '@pos/contracts';
import { ThemeStyles } from '@pos/ui-web';
import { z } from 'zod';
import { sections } from '@pos/contracts';
import { Operations } from './pages/Operations';
import { SignIn } from './SignIn';
import { Empty, Shell } from './Shell';
import { ConsoleProvider, useConsole } from './session';
import { DevicesPage } from './pages/Devices';
import { OverviewPage } from './pages/Overview';
import { ServerPage } from './pages/Server';
import { ShopPage, ShopsPage } from './pages/Shops';

/** Alamat halaman tidak berubah saat masuk ulang, jadi pengelola kembali ke layar yang sama. */
function Gate() {
  const { admin, restoring } = useConsole();
  if (restoring) return null;
  if (!admin) return <SignIn />;
  return (
    <Shell>
      <Outlet />
    </Shell>
  );
}
const root = createRootRoute({
  component: () => (
    <ConsoleProvider>
      <ThemeStyles />
      <Gate />
    </ConsoleProvider>
  ),
  notFoundComponent: () => (
    <div className="text-center">
      <Empty text="Halaman tidak ditemukan." />
      <Link to="/" className="font-semibold text-[var(--pos-action-primary)]">
        Ke ringkasan
      </Link>
    </div>
  ),
});
function ShopsRoute(): ReactNode {
  const search: { status?: PlatformShop['state'] | undefined } = useSearch({ strict: false });
  return <ShopsPage state={search.status} />;
}
function ShopRoute(): ReactNode {
  const { id = '' }: { id?: string } = useParams({ strict: false });
  return <ShopPage key={id} id={id} />;
}
function DevicesRoute(): ReactNode {
  const search: { kondisi?: PlatformDevice['health'] | undefined } = useSearch({ strict: false });
  return <DevicesPage health={search.kondisi} />;
}
const shops = createRoute({
  getParentRoute: () => root,
  path: '/toko',
  validateSearch: z.object({ status: z.enum(shopStates).optional().catch(undefined) }),
  component: ShopsRoute,
});
const shop = createRoute({
  getParentRoute: () => root,
  path: '/toko/$id',
  component: ShopRoute,
});
const devices = createRoute({
  getParentRoute: () => root,
  path: '/perangkat',
  validateSearch: z.object({ kondisi: platformDevice.shape.health.optional().catch(undefined) }),
  component: DevicesRoute,
});
const operations = createRoute({
  getParentRoute: () => root,
  path: '/ops/$section',
  validateSearch: z.object({ shop: z.uuid().optional().catch(undefined) }),
  component: OpsRoute,
});
function OpsRoute() {
  const { section: key }: { section?: string } = useParams({ strict: false });
  const { shop }: { shop?: string | undefined } = useSearch({ strict: false });
  const choice = z.enum(sections).safeParse(key);
  if (!choice.success) return <Empty text="Halaman tidak ditemukan." />;
  return <Operations key={choice.data + (shop ?? '')} section={choice.data} shop={shop} />;
}
const router = createRouter({
  routeTree: root.addChildren([
    createRoute({ getParentRoute: () => root, path: '/', component: OverviewPage }),
    operations,
    shops,
    shop,
    devices,
    createRoute({ getParentRoute: () => root, path: '/server', component: ServerPage }),
  ]),
});
declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router;
  }
}
const container = document.getElementById('root');
if (container)
  createRoot(container, observeFaults('cms')).render(<RouterProvider router={router} />);
