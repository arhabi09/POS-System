import { useEffect, useRef, useState } from 'react';
import { BackHandler, View } from 'react-native';
import {
  History as HistoryIcon,
  LogOut,
  Package,
  PackagePlus,
  RefreshCw,
  Settings as Cog,
  ShoppingCart,
  Undo2,
  Users,
  Wallet,
  Lock,
} from 'lucide-react-native';
import { Avatar, Button, T } from '../ui/kit';
import { PhoneStatus, TopBar } from '../ui/bars';
import { Drawer, Sheet, type MenuItem } from '../ui/overlays';
import { useUi } from '../ui/theme';
import { request, type Binding, type Cashier } from '../terminal';
import { useRegister } from '../sales/register';
import { pendingTotal } from '../sales/db';
import { canSell } from '../sales/offline';
import { useSale } from '../sales/sale';
import { SellScreen } from '../sell/SellScreen';
import { PayScreen, PaidScreen } from '../sell/PayScreen';
import { Approval } from '../sales/Approval';
import type { DisplayPreferences } from '@pos/constants';
import { Settings } from './Settings';
import { OpenShift } from '../shift/OpenShift';
import { CashMove } from '../shift/CashMove';
import { CloseShift } from '../shift/CloseShift';
import { Handover } from '../shift/Handover';
import { shiftName } from '../shift/logic';
import { OfflineLock } from '../device/OfflineLock';
import { History } from '../more/History';
import { RefundScreen } from '../more/RefundScreen';
import { Stock } from '../more/Stock';
import { Receive } from '../more/Receive';
import { SyncCenter } from '../more/SyncCenter';

type Route =
  | 'sell'
  | 'history'
  | 'refund'
  | 'stock'
  | 'receive'
  | 'sync'
  | 'cash'
  | 'handover'
  | 'close'
  | 'settings';

/** Kerangka kasir setelah masuk: Top bar dengan menu ☰, layar Jual, shift dan Lainnya. */
export function CashierApp({
  binding,
  cashier,
  onLock,
  prefs,
  onPrefs,
  permissionPrompt,
}: {
  binding: Binding;
  cashier: Cashier;
  onLock: () => void;
  prefs: DisplayPreferences;
  onPrefs: (next: DisplayPreferences) => void;
  permissionPrompt: (open: boolean) => void;
}) {
  const { tr, locale } = useUi();
  const reg = useRegister({
    binding,
    token: cashier.accessToken,
    cashierMid: cashier.mid,
    validUntil: cashier.accessToken ? undefined : cashier.validUntil,
    tr,
    onDenied: onLock,
  });
  const sale = useSale(reg, binding, cashier.accessToken ? undefined : cashier.validUntil);
  const [step, setStep] = useState<'catalog' | 'pay'>('catalog');
  const [route, setRoute] = useState<Route>('sell');
  const [menu, setMenu] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const [unsent, setUnsent] = useState(0);
  const validUntil = cashier.accessToken ? undefined : cashier.validUntil;
  const expired = !canSell(validUntil, now);
  const first = cashier.name.split(/\s+/)[0] ?? cashier.name;
  const shiftLabel = reg.shift ? `${shiftName(reg.shift.openedAt, locale)} · ${first}` : undefined;
  useEffect(() => {
    if (validUntil === undefined) return;
    const timer = setTimeout(
      () => {
        setNow(Date.now());
      },
      Math.max(0, validUntil - Date.now()) + 50,
    );
    return () => {
      clearTimeout(timer);
    };
  }, [validUntil]);
  const alive = useRef(true);
  useEffect(
    () => () => {
      alive.current = false;
    },
    [],
  );
  useEffect(() => {
    if (expired && reg.db) void pendingTotal(reg.db).then(setUnsent);
  }, [expired, reg.db, reg.counts.pending]);
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (route === 'sell') return false;
      setRoute('sell');
      return true;
    });
    return () => {
      sub.remove();
    };
  }, [route]);
  const go = (next: Route) => {
    reg.setMessage('');
    setMenu(false);
    setRoute(next);
  };
  const back = () => {
    go('sell');
  };
  const online = reg.online;
  const pending = reg.counts.pending;

  if (expired)
    return (
      <>
        <PhoneStatus online={false} pending={pending} shift={shiftLabel} />
        <OfflineLock
          pending={pending}
          pendingTotal={unsent}
          shift={shiftLabel}
          lastOnline={reg.lastSync}
          busy={reg.busy}
          error={reg.message}
          onRetry={() => {
            void request('health').then(onLock, () => {
              if (alive.current) reg.setMessage(tr('Masih offline.', 'Still offline.'));
            });
          }}
        />
      </>
    );
  if (!reg.db || !reg.server)
    return (
      <>
        <PhoneStatus online={online} pending={pending} />
        <View style={{ flex: 1, padding: 16, justifyContent: 'center', gap: 16 }}>
          <T size={14} color="text.secondary" center>
            {reg.busy ? tr('Menyiapkan kasir…', 'Preparing register…') : reg.message}
          </T>
          {!reg.busy && (
            <Button
              label={tr('Keluar (ganti kasir)', 'Sign out (switch cashier)')}
              icon={LogOut}
              tone="secondary"
              onPress={onLock}
            />
          )}
        </View>
      </>
    );
  if (!reg.shift)
    return (
      <>
        <PhoneStatus online={online} pending={pending} />
        <OpenShift reg={reg} cashier={first} onLock={onLock} />
      </>
    );
  const counting = route === 'close' || (reg.ended && ['sell', 'cash', 'handover'].includes(route));
  if (counting || route === 'cash' || route === 'handover')
    return (
      <>
        <PhoneStatus online={online} pending={pending} shift={shiftLabel} />
        {!counting && route === 'cash' && <CashMove reg={reg} onBack={back} />}
        {counting && (
          <CloseShift
            reg={reg}
            cashier={first}
            onBack={
              reg.ended
                ? () => {
                    go('history');
                  }
                : back
            }
            onClosed={back}
          />
        )}
        {!counting && route === 'handover' && (
          <Handover reg={reg} cashier={first} onBack={back} onDone={onLock} />
        )}
        <ApprovalSheet reg={reg} requester={first} />
      </>
    );

  const items: MenuItem[] = [
    { key: 'sell', label: tr('Jual', 'Sell'), icon: ShoppingCart },
    { key: 'history', label: tr('Riwayat transaksi', 'Transaction history'), icon: HistoryIcon },
    { key: 'refund', label: tr('Refund & tukar', 'Refund & exchange'), icon: Undo2 },
    {
      key: 'stock',
      label: tr('Stok', 'Stock'),
      icon: Package,
      disabled: !cashier.permissions.includes('inventory.read'),
    },
    ...(cashier.permissions.includes('purchasing.terminal')
      ? [{ key: 'receive', label: tr('Barang masuk', 'Goods receipt'), icon: PackagePlus }]
      : []),
    {
      key: 'sync',
      label: tr('Pusat sinkron', 'Sync center'),
      icon: RefreshCw,
      sub: `${String(pending)} ${tr('tertunda', 'pending')} · ${String(reg.counts.failed)} ${tr('gagal', 'failed')}`,
    },
    { key: 'cash', label: tr('Kas masuk / keluar', 'Cash in / out'), icon: Wallet },
    { key: 'handover', label: tr('Serah terima shift', 'Shift handover'), icon: Users },
    { key: 'close', label: tr('Tutup shift', 'Close shift'), icon: Lock },
    { key: 'settings', label: tr('Pengaturan', 'Settings'), icon: Cog },
    {
      key: 'lock',
      label: tr('Keluar (ganti kasir)', 'Sign out (switch cashier)'),
      icon: LogOut,
      danger: true,
    },
  ];
  return (
    <>
      <TopBar
        title={`${binding.outlet} · ${first}`}
        sub={`${tr('Shift', 'Shift')} ${shiftName(reg.shift.openedAt, locale)} · ${binding.terminal}`}
        online={online}
        pending={pending}
        onMenu={() => {
          setMenu(true);
        }}
      />
      <View style={{ flex: 1 }}>
        {route === 'sell' &&
          (sale.receipt ? (
            <PaidScreen
              reg={reg}
              sale={sale}
              onNew={() => {
                sale.setReceipt(undefined);
                setStep('catalog');
              }}
            />
          ) : step === 'pay' && sale.totals ? (
            <PayScreen
              permissionPrompt={permissionPrompt}
              reg={reg}
              sale={sale}
              onBack={() => {
                setStep('catalog');
              }}
            />
          ) : (
            <SellScreen
              reg={reg}
              sale={sale}
              outlet={binding.oid}
              permissionPrompt={permissionPrompt}
              onBrowse={() => {
                setStep('catalog');
              }}
              onPay={() => {
                reg.setMessage('');
                setStep('pay');
              }}
            />
          ))}
        {route === 'refund' && (
          <RefundScreen sale={sale} reg={reg} onBack={back} onRelogin={onLock} />
        )}
        {route === 'stock' && (
          <Stock
            reg={reg}
            outlet={binding.oid}
            permissions={cashier.permissions}
            permissionPrompt={permissionPrompt}
            onBack={back}
            onDenied={onLock}
          />
        )}
        {route === 'receive' && (
          <Receive
            reg={reg}
            permissions={cashier.permissions}
            permissionPrompt={permissionPrompt}
            onBack={back}
            onDenied={onLock}
          />
        )}
        {route === 'history' && <History reg={reg} onBack={back} />}
        {route === 'sync' && <SyncCenter reg={reg} onBack={back} />}
        {route === 'settings' && (
          <Settings
            prompt={permissionPrompt}
            prefs={prefs}
            onChange={onPrefs}
            onBack={back}
            onLock={onLock}
          />
        )}
      </View>
      <Drawer
        open={menu}
        onClose={() => {
          setMenu(false);
        }}
        current={route}
        items={items}
        onSelect={(key) => {
          if (key === 'lock') onLock();
          else go(key as Route);
        }}
        header={
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <Avatar name={cashier.name} size={44} />
            <View style={{ flex: 1 }}>
              <T size={16} weight={700} lines={1}>
                {cashier.name}
              </T>
              <T size={12} weight={500} color="text.secondary" lines={1}>
                {binding.outlet} · {binding.terminal}
              </T>
            </View>
          </View>
        }
      />
      <ApprovalSheet reg={reg} requester={first} />
    </>
  );
}

function ApprovalSheet({
  reg,
  requester,
}: {
  reg: ReturnType<typeof useRegister>;
  requester: string;
}) {
  const { tr } = useUi();
  const close = () => {
    reg.setAsk(null);
  };
  return (
    <Sheet
      open={!!reg.ask}
      onClose={close}
      title={
        reg.ask?.action === 'credit'
          ? tr('Kasbon melebihi limit', 'Credit limit exceeded')
          : tr('Butuh persetujuan', 'Approval needed')
      }
    >
      {reg.ask && (
        <Approval
          ask={reg.ask}
          token={reg.token ?? ''}
          device={reg.did}
          requester={requester}
          onCancel={close}
        />
      )}
    </Sheet>
  );
}
