import {
  RefundCost1798020000000,
  RefundMovements1798030000001,
  RefundParts1798040000000,
  Settlements1798010000000,
} from '@pos/backend-sales';
import { SyncEvidence1798010000001 } from '@pos/backend-sync';
import { Pilot1798000000000 } from '@pos/backend-audit';
import { Reports1797984000000 } from '@pos/backend-reporting';
import { Kitchen1797976800000 } from '@pos/backend-fnb';
import { Ledger1797973200000 } from '@pos/backend-accounting';
import { PurchaseMovements1797836411000, Purchasing1797836409000 } from '@pos/backend-purchasing';
import {
  PurchaseFiles1797836410000,
  PaymentEvidence1797836400000,
} from '@pos/backend-file-storage';
import { Customers1797562824000 } from '@pos/backend-customer';
import { Promotions1797836407000, Receivables1797562826000 } from '@pos/backend-sales';
import { CashControls1797562825000 } from '@pos/backend-cash-management';
import {
  Overpayments1797836406000,
  OwnerPinReset1798124400001,
  Cancelled1797836408000,
  Merchant1797836402000,
  PaymentOperations1797836401000,
} from '@pos/backend-payment';
import { Operations1798534800000, PlatformConsole1798146000000 } from '@pos/backend-platform';
import { FractionalUnits1798050000000, Catalog1797562809000 } from '@pos/backend-catalog';
import { CashierPrice1798563600000, Prices1797562810000 } from '@pos/backend-pricing';
import {
  Sales1797562813000,
  SalesExtras1797836405000,
  SalesB1797562819000,
  SalesReview1797562821000,
  SalesReasons1797562823000,
} from '@pos/backend-sales';
import { Payments1797562814000 } from '@pos/backend-payment';
import { Drawer1797562815000, DrawerRefund1797562820000 } from '@pos/backend-cash-management';
import { DeviceStatus1797562822000, Push1797562817000 } from '@pos/backend-sync';
import {
  SalesAccounts1797562816000,
  StockJournal1797562812000,
  AccountsTemplate1797562806000,
} from '@pos/backend-accounting';
import {
  PublicPlans1798502400000,
  Billing1797987600000,
  Trials1797562805000,
} from '@pos/backend-subscription';
import {
  CostAdjustments1798030000000,
  SaleStock1797562818000,
  Stock1797562811000,
  Locations1797562804000,
} from '@pos/backend-inventory';
import { permissionCodes, Access1797562803000 } from '@pos/backend-authorization';
import { Registers1797562807000, Workspaces1797562802000 } from '@pos/backend-core';
import {
  AccountSecurity1798124400000,
  Mobile1798588800000,
  MobileReasons1798592400000,
  Devices1797562808000,
  Accounts1797562801000,
} from '@pos/backend-identity';
import { Foundation1797557400000 } from '@pos/backend-shared-kernel/database';
import { DataSource } from 'typeorm';
import { installJobsSchema } from './jobs/install-schema.js';

export async function checkIsolation(db: DataSource): Promise<void> {
  const missing = await db.query<{ name: string }[]>(`
   SELECT c.oid::regclass::text AS name FROM pg_class c
   JOIN pg_attribute a ON a.attrelid=c.oid AND a.attname='tenant_id' AND NOT a.attisdropped
   WHERE c.relkind IN ('r','p') AND NOT (
     c.relrowsecurity AND c.relforcerowsecurity AND EXISTS (
       SELECT FROM pg_policy p WHERE p.polrelid=c.oid AND p.polname='tenant_isolation'
       AND p.polcmd='*' AND p.polqual IS NOT NULL AND p.polwithcheck IS NOT NULL
     )
   )`);
  if (missing.length)
    throw new Error('RLS belum lengkap: ' + missing.map((row) => row.name).join(', '));
}

export async function migrate(
  url: string,
  action: string,
  environment: string | undefined,
): Promise<void> {
  if (action === 'rollback' && environment !== 'development' && environment !== 'test')
    throw new Error('Rollback hanya untuk development atau test.');
  const db = new DataSource({
    type: 'postgres',
    url,
    schema: 'shared_kernel',
    synchronize: false,
    migrations: [
      Foundation1797557400000,
      Accounts1797562801000,
      Workspaces1797562802000,
      Access1797562803000,
      Locations1797562804000,
      Trials1797562805000,
      AccountsTemplate1797562806000,
      Registers1797562807000,
      Devices1797562808000,
      Catalog1797562809000,
      Prices1797562810000,
      Stock1797562811000,
      StockJournal1797562812000,
      Sales1797562813000,
      Payments1797562814000,
      Drawer1797562815000,
      SalesAccounts1797562816000,
      Push1797562817000,
      SaleStock1797562818000,
      SalesB1797562819000,
      DrawerRefund1797562820000,
      SalesReview1797562821000,
      DeviceStatus1797562822000,
      SalesReasons1797562823000,
      Customers1797562824000,
      CashControls1797562825000,
      Receivables1797562826000,
      PaymentEvidence1797836400000,
      PaymentOperations1797836401000,
      Merchant1797836402000,
      SalesExtras1797836405000,
      Overpayments1797836406000,
      Promotions1797836407000,
      Cancelled1797836408000,
      Purchasing1797836409000,
      PurchaseFiles1797836410000,
      PurchaseMovements1797836411000,
      Ledger1797973200000,
      Kitchen1797976800000,
      Reports1797984000000,
      Billing1797987600000,
      Pilot1798000000000,
      Settlements1798010000000,
      SyncEvidence1798010000001,
      RefundCost1798020000000,
      CostAdjustments1798030000000,
      RefundMovements1798030000001,
      RefundParts1798040000000,
      FractionalUnits1798050000000,
      AccountSecurity1798124400000,
      Mobile1798588800000,
      MobileReasons1798592400000,
      OwnerPinReset1798124400001,
      PlatformConsole1798146000000,
      PublicPlans1798502400000,
      Operations1798534800000,
      CashierPrice1798563600000,
    ],
  });
  await db.initialize();
  try {
    const [role] = await db.query<{ ok: boolean }[]>("SELECT current_user='pos_migrator' AS ok");
    if (!role?.ok) throw new Error('Gunakan pos_migrator.');
    if (action === 'rollback') {
      await db.undoLastMigration();
      return;
    }
    if (action === 'migrate') {
      // TypeORM membutuhkan schema riwayat sebelum migrasi pertama.
      await db.query('CREATE SCHEMA IF NOT EXISTS shared_kernel');
      await db.runMigrations();
      await checkIsolation(db);
      await installJobsSchema(url);
      return;
    }
    if (action !== 'seed') throw new Error('Perintah database tidak dikenal.');
    if (await db.showMigrations()) throw new Error('Jalankan db:migrate terlebih dahulu.');
    await db.query(
      'INSERT INTO "authorization".permissions(code) SELECT unnest($1::text[]) ON CONFLICT DO NOTHING',
      [permissionCodes],
    );
    const stored = await db.query<{ code: string }[]>(
      'SELECT code FROM "authorization".permissions',
    );
    if (stored.length !== permissionCodes.length)
      throw new Error('Katalog izin tidak sesuai deklarasi.');
  } finally {
    await db.destroy();
  }
}
