import { useEffectEvent, useEffect, useReducer, useRef, useState } from 'react';
import { AppState } from 'react-native';
import Constants from 'expo-constants';
import { salesState, snapshotSchema, type SalesState } from '@pos/contracts';
import { CheckoutOffline, Denied, request, Unreachable, type Binding } from '../terminal';
import type { ApprovalAsk } from './Approval';
import { nextQueue } from './receipt';
import { cartReducer, emptyCart, type Cart } from './cart';
import { canSell } from './offline';
import {
  adoptShift,
  currentShift,
  loadSnapshot,
  meta,
  openSalesDb,
  outboxCounts,
  parkCart,
  parkedCarts,
  saveSnapshot,
  setMeta,
  shiftReceipts,
  type LocalShift,
  type Parked,
  type SalesDb,
} from './db';
import { refreshCustomers } from './customers';
import { drain } from './drain';
import { endedShift } from '../shift/logic';

export type RegisterProps = {
  solo?: boolean;
  binding: Binding;
  /** Kosong bila kasir masuk offline dengan paket PIN. */
  token?: string | undefined;
  cashierMid?: string | undefined;
  validUntil?: number | undefined;
  tr: (id: string, en: string) => string;
  onDenied: () => void;
};
export type Receipt = { receipt: string; total: string; printout: string | null };

export const jakartaDate = () =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date());

/**
 * Status kasir untuk satu sesi: basis data lokal, shift, katalog, outbox dan sinkronisasi.
 * Dipakai bersama oleh layar Jual, shift dan Lainnya.
 */
export function useRegister({
  binding,
  solo,
  token,
  cashierMid,
  validUntil,
  tr,
  onDenied,
}: RegisterProps) {
  const did = binding.did;
  const dbRef = useRef<SalesDb | undefined>(undefined);
  /** Keranjang terbuka saat ini; diparkir otomatis bila sesi terkunci. */
  const cartRef = useRef<Cart | undefined>(undefined);
  // Keranjang tinggal di sini agar tetap utuh saat kasir berpindah layar lewat menu.
  const [cart, dispatch] = useReducer(cartReducer, emptyCart);
  useEffect(() => {
    cartRef.current = cart;
  }, [cart]);
  const [catalog, setCatalog] = useState<Awaited<ReturnType<typeof loadSnapshot>>>();
  const [online, setOnline] = useState(!!token);
  const [db, setDb] = useState<SalesDb>();
  const [server, setServer] = useState<SalesState>();
  const [shift, setShift] = useState<LocalShift | null>(null);
  const [counts, setCounts] = useState({ pending: 0, failed: 0 });
  const [busy, setBusy] = useState(true);
  const [message, setMessage] = useState('');
  const [ask, setAsk] = useState<ApprovalAsk | null>(null);
  const [parked, setParked] = useState<Parked[]>([]);
  const [receipts, setReceipts] = useState<Receipt[]>([]);
  const [lastSync, setLastSync] = useState<string>();
  const [ended, setEnded] = useState<string>();

  function fail(err: unknown) {
    if (err instanceof CheckoutOffline) return; // TopBar mengikuti status koneksi.
    if (err instanceof Denied && err.status === 401) onDenied();
    else if (err instanceof Unreachable)
      setMessage(
        tr(
          'Tersimpan di perangkat. Akan dikirim saat online.',
          'Saved on device. Will send when online.',
        ),
      );
    else
      setMessage(
        err instanceof Error ? err.message : tr('Terjadi kesalahan.', 'Something went wrong.'),
      );
  }
  async function sync(d: SalesDb) {
    if (!token) {
      setCounts(await outboxCounts(d));
      return;
    }
    // Push dulu agar snapshot berikutnya sudah memuat penjualan yang baru diterima server.
    try {
      await drain(binding, token, d);
    } catch (e) {
      if (e instanceof Unreachable) setOnline(false);
      throw e;
    } finally {
      setCounts(await outboxCounts(d));
    }
    const now = new Date().toISOString();
    await request(
      'sync/status',
      {
        ...(await outboxCounts(d)),
        lastSync: now,
        deviceTime: now,
        appVersion: Constants.expoConfig?.version ?? '0.0.0',
      },
      token,
      did,
    ).catch(() => undefined);
    try {
      const last = await loadSnapshot(d);
      await saveSnapshot(
        d,
        snapshotSchema.parse(
          await request(`identity/cashier/snapshot?version=${last.version}`, undefined, token, did),
        ),
      );
      setCatalog(await loadSnapshot(d));
      await refreshCustomers(d, token, did);
      const before = await currentShift(d);
      const { pending } = await outboxCounts(d);
      const fresh = salesState.parse(
        await request('identity/cashier/sales', undefined, token, did),
      );
      if (solo && before && before.businessDate < jakartaDate() && !pending && !fresh.shift) {
        await d.runAsync("UPDATE shifts SET status='closed' WHERE id=?", before.id);
        setShift((current) => (current?.id === before.id ? null : current));
        setEnded(undefined);
      } else setEnded(endedShift(before, pending, fresh.shift));
      // Jangan mengganti aturan harga saat kasir sudah menawarkan total ke pelanggan.
      if (!cartRef.current?.lines.length) {
        setServer(fresh);
        await setMeta(d, 'state', JSON.stringify(fresh));
      }
      setOnline(true);
      setLastSync(now);
      await setMeta(d, 'lastOnline', now);
    } catch (err) {
      if (!(err instanceof Unreachable)) throw err;
      setOnline(false);
    }
  }
  function run(work: (d: SalesDb) => Promise<void>) {
    if (!db || busy) return;
    setBusy(true);
    setMessage('');
    const expired = !canSell(validUntil, Date.now());
    (expired
      ? Promise.reject(
          new Error(
            tr(
              'Sesi offline sudah lewat 24 jam. Masuk online untuk melanjutkan.',
              'Offline session expired after 24 hours. Sign in online to continue.',
            ),
          ),
        )
      : work(db)
    )
      .catch(fail)
      .finally(() => {
        setBusy(false);
      });
  }
  async function refreshReceipts(d: SalesDb, s: LocalShift | null) {
    setReceipts(s ? await shiftReceipts(d, s.id) : []);
  }

  const syncCurrent = useEffectEvent((d: SalesDb) => sync(d));
  useEffect(() => {
    const alive = { current: true };
    const latest = cartRef;
    (async () => {
      const d = await openSalesDb(binding.personal ? binding.tid + '-' + binding.did : binding.tid);
      let state: SalesState;
      try {
        if (!token) throw new Unreachable('offline');
        state = salesState.parse(await request('identity/cashier/sales', undefined, token, did));
        await setMeta(d, 'state', JSON.stringify(state));
      } catch (err) {
        if (!(err instanceof Unreachable)) throw err;
        const cached = await meta(d, 'state');
        if (!cached)
          throw new Error(
            tr(
              'Hubungkan internet sekali agar perangkat menyimpan data kasir.',
              'Connect once so the device can store register data.',
            ),
            { cause: err },
          );
        state = { ...salesState.parse(JSON.parse(cached)), cashier: cashierMid ?? '' };
        setOnline(false);
      }
      setCatalog(await loadSnapshot(d));
      if (state.shift && !(await currentShift(d))) await adoptShift(d, state.shift);
      const local = await currentShift(d);
      if (!alive.current) return;
      dbRef.current = d;
      setDb(d);
      setServer(state);
      setShift(local);
      setLastSync(await meta(d, 'lastOnline'));
      setParked(await parkedCarts(d));
      await refreshReceipts(d, local);
      await sync(d);
    })()
      .catch(fail)
      .finally(() => {
        if (alive.current) setBusy(false);
      });
    const tick = setInterval(() => {
      if (dbRef.current) void syncCurrent(dbRef.current).catch(() => undefined);
    }, 60000);
    const listener = AppState.addEventListener('change', (next) => {
      if (next === 'active' && dbRef.current)
        void syncCurrent(dbRef.current).catch(() => undefined);
    });
    return () => {
      alive.current = false;
      clearInterval(tick);
      listener.remove();
      // Sesi terkunci (batas offline atau validasi ulang online): keranjang diparkir otomatis.
      const d = dbRef.current;
      const open = latest.current;
      if (d && open?.lines.length)
        void parkedCarts(d)
          .then((list) =>
            parkCart(d, 'Otomatis', JSON.stringify(open), nextQueue(list.map((x) => x.queue))),
          )
          .catch(() => undefined);
    };
    // Dimuat sekali per sesi kasir; komponen dipasang ulang saat kasir berganti.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const approve = (a: ApprovalAsk) => {
    if (!token) {
      setMessage(tr('Persetujuan memerlukan koneksi.', 'Approval needs a connection.'));
      return;
    }
    setAsk({
      ...a,
      done: (id) => {
        setAsk(null);
        a.done(id);
      },
    });
  };

  return {
    tr,
    did,
    token,
    db,
    server,
    settings: server?.settings,
    shift,
    setShift,
    /** Shift ini sudah ditutup di server; kasir harus menghitung kas sebelum berjualan lagi. */
    ended: !!shift && ended === shift.id,
    catalog,
    online,
    counts,
    busy,
    message,
    setMessage,
    run,
    sync,
    fail,
    ask,
    setAsk,
    approve,
    cart,
    dispatch,
    parked,
    setParked,
    receipts,
    refreshReceipts,
    cartRef,
    lastSync,
  };
}
export type Register = ReturnType<typeof useRegister>;
