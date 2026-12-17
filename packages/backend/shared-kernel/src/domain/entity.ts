export abstract class Entity<TId extends string> {
  constructor(readonly id: TId) {}

  equals(other: Entity<TId>): boolean {
    return other.constructor === this.constructor && other.id === this.id;
  }
}
