import type { DomainEvent } from '../domain/domain-event';

/** Menulis event ke outbox di transaksi yang sama (TDD 09). */
export interface EventBus {
  publish(events: DomainEvent[]): Promise<void>;
}
