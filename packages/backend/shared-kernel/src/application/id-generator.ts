import { v7 } from 'uuid';

export interface IdGenerator {
  next(): string;
}

/** UUID v7 terurut waktu sesuai konvensi database. */
export class UuidV7Generator implements IdGenerator {
  next(): string {
    return v7();
  }
}
