import { describe, expect, it } from 'vitest';

import { AggregateRoot } from './aggregate-root.js';
import { Entity } from './entity.js';
import { AppError, ConflictError, NotFoundError, ValidationError } from './errors.js';
import { ValueObject } from './value-object.js';
import type { DomainEvent } from './domain-event.js';

class Product extends Entity<string> {}

class Sale extends AggregateRoot<string> {
  complete(event: DomainEvent): void {
    this.addEvent(event);
  }
}

class Money extends ValueObject<{ amount: string; currency: string }> {}

const event: DomainEvent = {
  eventId: 'e1',
  eventType: 'sales.sale_completed',
  occurredAt: '2026-12-17T03:00:00Z',
  payload: {},
};

describe('errors', () => {
  it('keeps the code, details and error identity', () => {
    const error = new NotFoundError('CATALOG_PRODUCT_NOT_FOUND', 'Produk tidak ditemukan.', {
      id: 'p1',
    });
    expect(error).toBeInstanceOf(AppError);
    expect(error).toBeInstanceOf(Error);
    expect(error.code).toBe('CATALOG_PRODUCT_NOT_FOUND');
    expect(error.kind).toBe('not_found');
    expect(error.details).toEqual({ id: 'p1' });
    expect(error.name).toBe('NotFoundError');
  });

  it('defaults details to null and exposes distinct kinds', () => {
    expect(new ConflictError('X', 'x').details).toBeNull();
    expect(new ValidationError('X', 'x').kind).toBe('validation');
  });
});

describe('entity and aggregate', () => {
  it('compares entities by id', () => {
    expect(new Product('p1').equals(new Product('p1'))).toBe(true);
    expect(new Product('p1').equals(new Product('p2'))).toBe(false);
  });

  it('drains domain events once', () => {
    const sale = new Sale('s1');
    sale.complete(event);
    expect(sale.pullEvents()).toEqual([event]);
    expect(sale.pullEvents()).toEqual([]);
  });
});

describe('value object', () => {
  it('compares structurally', () => {
    const a = new Money({ amount: '1.0000', currency: 'IDR' });
    expect(a.equals(new Money({ amount: '1.0000', currency: 'IDR' }))).toBe(true);
    expect(a.equals(new Money({ amount: '2.0000', currency: 'IDR' }))).toBe(false);
  });
});
