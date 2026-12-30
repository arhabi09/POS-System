import type { Session } from '@pos/contracts';
import { requireNativeModule } from 'expo';
interface Vault {
  rememberOwner(value: string): Promise<void>;
  hasOwner(): Promise<boolean>;
  owner(): Promise<string | null>;
  shareReport(ext: string, data: string): Promise<void>;
  lastCrash?(): Promise<string | null>;
  printers(bt: boolean): Promise<{ id: string; name: string }[]>;
  paper(): Promise<string | null>;
  setPaper(input: string): Promise<void>;
  thermal(id: string, text: string, drawer: boolean): Promise<void>;
  printQueue(): Promise<string | null>;
  saveQueue(input: string): Promise<void>;
  publicKey(): Promise<string>;
  sign(value: string): Promise<string>;
  binding(): Promise<string | null>;
  bind(value: string): Promise<void>;
  forget(code: string): Promise<void>;
  cache(code: string, value: string): Promise<void>;
  offline(code: string, pin: string): Promise<string | null>;
  databaseKey(tenant: string): Promise<string>;
  sha256(value: string): Promise<string>;
}
export const vault = requireNativeModule<Vault>('Terminal');
export type Binding = {
  personal?: boolean;
  tid: string;
  did: string;
  oid: string;
  business: string;
  outlet: string;
  terminal: string;
  serverKey: string;
};
export type Owner = Session & { refreshToken?: string };
/** Jawaban login saat verifikasi dua langkah aktif: belum ada sesi, hanya tiket lima menit. */
export type Challenge = { mfa: true; ticket: string };
/** Isi langkah kedua: enam digit berarti autentikator, selain itu kode pemulihan. */
export const factor = (value: string) => {
  const text = value.trim();
  return /^\d{6}$/.test(text) ? { code: text } : { recovery: text };
};
/** Tiket masih dapat dipakai selama server menyebut sisa percobaan. */
export const retryable = (err: unknown) =>
  !(err instanceof Denied) || err.status !== 401 || /Sisa [1-9]/.test(err.message);
export type Device = { did: string; oid: string; name: string };
export type Cashier = {
  sid?: string;
  onlineOnly?: boolean;
  provisional?: boolean;
  solo?: boolean;
  opening?: string;
  mobileAccess?: boolean;
  name: string;
  accessToken?: string;
  validUntil?: number;
  /** ID keanggotaan dari paket PIN offline. */
  mid?: string;
  permissions: string[];
};
const development = typeof __DEV__ !== 'undefined' && __DEV__;
const origin =
  (process.env.EXPO_PUBLIC_API_URL as string | undefined) ??
  (development ? 'http://10.0.2.2:3000' : '');
export class Denied extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}
export class Unreachable extends Error {}
export class CheckoutOffline extends Error {}
export async function request<T>(
  path: string,
  body?: object,
  token?: string,
  did?: string,
  personal = false,
): Promise<T> {
  if (!origin.startsWith('https://') && !(development && origin.startsWith('http://')))
    throw new Error('Konfigurasi HTTPS diperlukan.');
  const controller = new AbortController();
  const timer = setTimeout(() => {
    controller.abort();
  }, 8000);
  let response: Response;
  try {
    response = await fetch(origin + '/v1/' + path, {
      method: body ? 'POST' : 'GET',
      signal: controller.signal,
      credentials: 'omit',
      headers: {
        'X-Client-Platform': 'android',
        ...(personal ? { 'X-Mobile-Session': 'personal' } : {}),
        ...(body ? { 'Content-Type': 'application/json' } : {}),
        ...(token ? { Authorization: 'Bearer ' + token } : {}),
        ...(did ? { 'X-Device-Id': did } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
  } catch {
    throw new Unreachable('Tidak terhubung ke server.');
  } finally {
    clearTimeout(timer);
  }
  const json = (await response.json()) as { data: T; error?: { message: string } };
  if (!response.ok) throw new Denied(response.status, json.error?.message ?? 'Akses ditolak.');
  return json.data;
}
export async function unlock(
  binding: Binding,
  code: string,
  pin: string,
  drain?: (binding: Binding, token: string) => Promise<void>,
): Promise<Cashier> {
  if (!/^[A-Z0-9_-]{2,20}$/.test(code) || !/^\d{6}$/.test(pin))
    throw new Denied(400, 'Isi kode karyawan dan PIN enam digit.');
  const { tid, did } = binding;
  const path = 'identity/devices/' + did;
  let challenge: string;
  try {
    challenge = (await request<{ challenge: string }>(path + '/challenge', { tid })).challenge;
  } catch (err) {
    if (!(err instanceof Unreachable)) throw err;
    const cached = await vault.offline(code, pin);
    if (!cached) throw new Error('PIN tidak cocok atau perlu validasi online.', { cause: err });
    return JSON.parse(cached) as Cashier;
  }
  const signature = await vault.sign(challenge);
  // Once a challenge is obtained, never fall back after submitting a PIN.
  await vault.forget(code);
  const data = await request<Cashier & { packet?: object; syncOnly?: boolean }>(
    path + '/token',
    { tid, code, pin, challenge, signature },
    undefined,
    did,
  );
  if (data.syncOnly) {
    await vault.bind(JSON.stringify(binding));
    if (data.accessToken) {
      await drain?.(binding, data.accessToken);
    }
    throw new Denied(403, 'Langganan berakhir. Hubungi pemilik untuk mengaktifkan kembali kasir.');
  }
  if (data.packet && !data.onlineOnly) await vault.cache(code, JSON.stringify(data.packet));
  else await vault.bind(JSON.stringify(binding));
  return {
    name: data.name,
    onlineOnly: !data.packet || !!data.onlineOnly,
    mobileAccess: !!data.mobileAccess,
    permissions: data.permissions,
    ...(data.accessToken ? { accessToken: data.accessToken } : {}),
  };
}
