import { useState } from 'react';
import { Button, Card } from '../ui/kit';
import { type Bank, type Api, allocation, encoded, evidence, field, line, rp } from './model';
export function Reconcile({
  bank,
  api,
  path,
  run,
}: {
  bank: Bank;
  api: Api;
  path: string;
  run: (fn: () => Promise<unknown>) => void;
}) {
  const [selected, select] = useState('');
  const [receipt, pick] = useState('');
  const [refund, toggle] = useState(false);
  const row = bank.statements.find((r) => r.id === selected);
  const source = bank.receipts.find((r) => r.id === receipt);
  return (
    <div className="space-y-4">
      <Card className="p-5">
        <h2 className="font-semibold">Rekonsiliasi bank</h2>
        <form
          className={line}
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            run(async () => {
              const file = f.get('file') as File;
              return api(path + '/statements', {
                version: 1,
                id: crypto.randomUUID(),
                bank: f.get('bank'),
                format: file.name.toLowerCase().endsWith('.xlsx') ? 'xlsx' : 'csv',
                content: await encoded(file, 500000),
              });
            });
          }}
        >
          <label>
            Rekening bank
            <input required name="bank" className={field} />
          </label>
          <input name="file" required type="file" accept=".csv,.xlsx" />
          <Button>Impor mutasi</Button>
        </form>
        <p className="text-xs">
          Kolom CSV / Excel · reference, amount, date, description, sender (opsional)
        </p>
      </Card>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="p-5">
          <h3 className="font-semibold">Mutasi bank</h3>
          {!bank.statements.length && <p>Belum ada mutasi.</p>}
          {bank.statements.map((s) => (
            <label key={s.id} className={line}>
              <input
                type="radio"
                checked={s.id === selected}
                disabled={!Number(s.remaining)}
                onChange={() => {
                  select(s.id);
                }}
              />
              <span className="flex-1">
                {s.posted.slice(0, 10)} · {s.bank}
                <br />
                {s.description} · {s.reference}
              </span>
              {Number(s.remaining) ? rp(s.remaining) : 'Cocok'}
            </label>
          ))}
        </Card>
        <Card className="p-5">
          <h3 className="font-semibold">Transaksi sistem</h3>
          {!row ? (
            'Pilih 1 baris bank'
          ) : (
            <form
              key={selected}
              onSubmit={(e) => {
                e.preventDefault();
                const f = new FormData(e.currentTarget);
                run(async () =>
                  api(path, {
                    command: {
                      id: crypto.randomUUID(),
                      type: 'match',
                      statement: selected,
                      items: allocation(bank, selected, f),
                    },
                  }),
                );
              }}
            >
              {bank.sources
                .filter((s) => s.bank === row.bank)
                .map((s) => (
                  <label key={s.id} className={line}>
                    {s.reference} · {rp(s.remaining)}
                    <input
                      className={field}
                      type="number"
                      min="0"
                      max={Number(s.remaining)}
                      placeholder="Alokasi"
                      name={s.id}
                    />
                  </label>
                ))}
              <Button className="mt-3">Cocokkan</Button>
            </form>
          )}
        </Card>
      </div>
      <Card className="p-5">
        <h2 className="font-semibold">Pencairan dan refund</h2>
        {!bank.receipts.length && <p>Belum ada penerimaan.</p>}
        {bank.receipts.map((r) => (
          <div key={r.id} className={line}>
            <span>
              {r.provider} · {r.reference} · {rp(r.amount)}
              <br />
              {r.overdue ? 'Terlambat · ' : ''}Sisa pencairan {rp(r.unsettled)} · Refund{' '}
              {rp(r.refunded)}
            </span>
            <Button
              disabled={!Number(r.unsettled)}
              onClick={() => {
                pick(r.id);
                toggle(false);
              }}
            >
              Cairkan
            </Button>
            <Button
              disabled={Number(r.amount) - Number(r.excess) <= Number(r.refunded)}
              onClick={() => {
                pick(r.id);
                toggle(true);
              }}
            >
              Refund
            </Button>
          </div>
        ))}
        {source && (
          <form
            key={receipt + String(refund)}
            className="grid gap-3 py-4 md:grid-cols-2"
            onSubmit={(e) => {
              e.preventDefault();
              const data = new FormData(e.currentTarget);
              run(async () => {
                const id = crypto.randomUUID();
                const proof = await evidence(api, data.get('file') as File);
                const shared = { id, payment: receipt, evidence: proof };
                return api(
                  path,
                  refund
                    ? {
                        pin: data.get('pin'),
                        ...(data.get('account')
                          ? { supervisor: { code: data.get('code'), pin: data.get('approval') } }
                          : {}),
                        command: {
                          ...shared,
                          type: 'refund',
                          ...(data.get('account') ? { account: data.get('account') } : {}),
                          amount: data.get('amount'),
                          reason: data.get('reason'),
                        },
                      }
                    : {
                        command: {
                          ...shared,
                          type: 'settle',
                          gross: data.get('amount'),
                          fee: data.get('fee'),
                          date: data.get('date'),
                          bank: data.get('bank'),
                          reference: data.get('reference'),
                        },
                      },
                );
              });
            }}
          >
            <strong>
              {refund ? 'Refund' : 'Pencairan'} · {source.reference}
            </strong>
            <input
              className={field}
              type="number"
              min="1"
              max={
                refund
                  ? Number(source.amount) - Number(source.refunded) - Number(source.excess)
                  : Number(source.unsettled)
              }
              name="amount"
              required
              placeholder="Nominal bruto"
            />
            {refund ? (
              <>
                <input className={field} name="reason" required placeholder="Alasan" />
                <input
                  className={field}
                  type="password"
                  name="pin"
                  required
                  placeholder="PIN Owner"
                />
                <details className="md:col-span-2">
                  <summary className="cursor-pointer text-primary">
                    Ganti rekening refund · perlu persetujuan supervisor
                  </summary>
                  <div className="grid gap-2 mt-3 md:grid-cols-3">
                    <input
                      className={field}
                      name="account"
                      placeholder="Rekening lain (opsional)"
                    />
                    <input className={field} name="code" placeholder="Kode supervisor" />
                    <input
                      className={field}
                      name="approval"
                      type="password"
                      autoComplete="off"
                      placeholder="PIN supervisor"
                    />
                  </div>
                </details>
              </>
            ) : (
              <>
                <input className={field} name="bank" required placeholder="Rekening bank" />
                <input
                  className={field}
                  name="reference"
                  required
                  placeholder="Referensi pencairan"
                />
                <input className={field} type="date" name="date" required />
                <input
                  className={field}
                  name="fee"
                  type="number"
                  min="0"
                  required
                  placeholder="Biaya"
                />
              </>
            )}
            <label>
              Bukti
              <input
                type="file"
                name="file"
                required
                accept="image/png,image/jpeg,image/webp,application/pdf"
              />
            </label>
            <Button>Konfirmasi {refund ? 'refund' : 'pencairan'}</Button>
          </form>
        )}
      </Card>
    </div>
  );
}
