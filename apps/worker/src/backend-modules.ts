import { SharedKernelModule } from '@pos/backend-shared-kernel';
import { CoreModule } from '@pos/backend-core';
import { IdentityModule } from '@pos/backend-identity';
import { AuthorizationModule } from '@pos/backend-authorization';
import { SubscriptionModule } from '@pos/backend-subscription';
import { CatalogModule } from '@pos/backend-catalog';
import { PricingModule } from '@pos/backend-pricing';
import { InventoryModule } from '@pos/backend-inventory';
import { PurchasingModule } from '@pos/backend-purchasing';
import { SalesModule } from '@pos/backend-sales';
import { FnbModule } from '@pos/backend-fnb';
import { ProductionModule } from '@pos/backend-production';
import { PaymentModule } from '@pos/backend-payment';
import { CashManagementModule } from '@pos/backend-cash-management';
import { AccountingModule } from '@pos/backend-accounting';
import { FixedAssetsModule } from '@pos/backend-fixed-assets';
import { CustomerModule } from '@pos/backend-customer';
import { AuditModule } from '@pos/backend-audit';
import { SyncModule } from '@pos/backend-sync';
import { ReportingModule } from '@pos/backend-reporting';
import { NotificationModule } from '@pos/backend-notification';
import { FileStorageModule } from '@pos/backend-file-storage';
import { PlatformModule } from '@pos/backend-platform';

export const backendModules = [
  SharedKernelModule,
  CoreModule,
  IdentityModule,
  AuthorizationModule,
  SubscriptionModule,
  CatalogModule,
  PricingModule,
  InventoryModule,
  PurchasingModule,
  SalesModule,
  FnbModule,
  ProductionModule,
  PaymentModule,
  CashManagementModule,
  AccountingModule,
  FixedAssetsModule,
  CustomerModule,
  AuditModule,
  SyncModule,
  ReportingModule,
  NotificationModule,
  FileStorageModule,
  PlatformModule,
];
