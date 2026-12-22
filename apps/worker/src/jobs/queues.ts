/** Antrean tetap sesuai TDD 15. Antrean `events.<consumer>` dibuat per consumer lewat `eventsQueue`. */
export const QUEUES = {
  reportsScheduled: 'reports.scheduled',
  reportsExport: 'reports.export',
  notifications: 'notifications',
  imports: 'imports',
  files: 'files',
  inventoryRecalculate: 'inventory.recalculate',
  syncSnapshot: 'sync.snapshot',
  billing: 'billing.daily',
  maintenance: 'maintenance',
} as const;

export type QueueName = (typeof QUEUES)[keyof typeof QUEUES];

/** Konkurensi awal per antrean (TDD 15). */
export const QUEUE_CONCURRENCY: Record<QueueName, number> = {
  'reports.scheduled': 4,
  'reports.export': 4,
  notifications: 20,
  imports: 2,
  files: 4,
  'inventory.recalculate': 2,
  'sync.snapshot': 2,
  'billing.daily': 1,
  maintenance: 1,
};

export const EVENTS_CONSUMER_CONCURRENCY = 10;

export function eventsQueue(consumer: string): string {
  return `events.${consumer}`;
}
