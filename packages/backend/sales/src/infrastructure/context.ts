/** Identitas kasir dan terminal yang sedang memproses peristiwa penjualan. */
export type SalesContext = {
  tid: string;
  oid: string;
  did: string;
  register: string;
  mid: string;
  permissions: string[];
};
