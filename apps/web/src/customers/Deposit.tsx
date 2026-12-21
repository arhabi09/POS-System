import { useEffect, useState } from 'react';
import { z } from 'zod';
import type { App } from '../app/session';
import { Button, Card } from '../ui/kit';
import { field, line, evidence } from '../cash/model';
import { rp, type Customer } from './model';
const ledger = z.object({
  balance: z.string(),
  history: z.array(
    z.object({ date: z.string(), reference: z.string(), kind: z.string(), amount: z.string() }),
  ),
});
export function Deposit({
  api,
  outlet,
  customer,
  refresh,
}: {
  api: App['api'];
  outlet: string;
  customer: Customer;
  refresh: () => void;
}) {
  const [data, set] = useState<z.infer<typeof ledger>>();
  const [issue, error] = useState('');
  const [busy, lock] = useState(false);
  const [order, pick] = useState('');
  const bill = customer.invoices.find((i) => i.order === order);
  const path = 'customers/' + outlet + '/' + customer.id + '/payments';
  useEffect(() => {
    let live = true;
    void api(path)
      .then((value) => {
        if (live) set(ledger.parse(value));
      })
      .catch(() => {
        if (live) error('Gagal memuat saldo deposit.');
      });
    return () => {
      live = false;
    };
    // Session recreates api on render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path]);
  async function submit(f: FormData) {
    lock(true);
    error('');
    try {
      const base = { id: crypto.randomUUID(), customer: customer.id, amount: f.get('amount') };
      const command = order
        ? { ...base, type: 'redeem', order }
        : {
            ...base,
            type: 'deposit',
            account: f.get('account'),
            reference: f.get('reference'),
            evidence: await evidence(api, f.get('proof') as File),
          };
      await api('payments/' + outlet, { command });
      refresh();
    } catch (err) {
      error(err instanceof Error ? err.message : 'Gagal mencatat deposit.');
    } finally {
      lock(false);
    }
  }
  return (
    <Card className="space-y-4 p-5">
      <h2 className="font-bold">Deposit pelanggan · {data ? rp(data.balance) : '—'}</h2>
      {issue && <p role="alert">{issue}</p>}
      {data && (
        <>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void submit(new FormData(e.currentTarget));
            }}
          >
            <fieldset disabled={busy} className="grid gap-3">
              <select
                className={field}
                aria-label="Tujuan"
                value={order}
                onChange={(e) => {
                  pick(e.target.value);
                }}
              >
                <option value="">Setor deposit lewat bank</option>
                {customer.invoices
                  .filter((i) => i.kind !== 'digital')
                  .map((i) => (
                    <option key={i.order} value={i.order}>
                      Bayar {i.receipt} · {rp(i.remaining)}
                    </option>
                  ))}
              </select>
              {!bill && (
                <>
                  <input
                    className={field}
                    name="account"
                    required
                    placeholder="Rekening bank penerima"
                  />
                  <input
                    className={field}
                    name="reference"
                    required
                    placeholder="Referensi mutasi"
                  />
                  <label>
                    Bukti penerimaan
                    <input
                      className={field}
                      name="proof"
                      type="file"
                      required
                      accept="image/png,image/jpeg,image/webp,application/pdf"
                    />
                  </label>
                </>
              )}
              <input
                className={field}
                name="amount"
                type="number"
                min="1"
                max={
                  bill ? Math.min(Number(data.balance), Number(bill.remaining)) : 999999999999999
                }
                required
                placeholder="Nominal (Rp)"
              />
              <Button disabled={!!bill && data.balance === '0'}>
                {bill ? 'Gunakan deposit' : 'Catat deposit'}
              </Button>
            </fieldset>
          </form>
          <h3 className="font-semibold">Riwayat pembayaran</h3>
          {!data.history.length && <p>Belum ada pembayaran.</p>}
          {data.history.map((r, i) => (
            <div key={i} className={line}>
              <span>
                {new Date(r.date).toLocaleDateString('id-ID')} · {r.kind}
                <br />
                {r.reference}
              </span>
              <b>{rp(r.amount)}</b>
            </div>
          ))}
        </>
      )}
    </Card>
  );
}
