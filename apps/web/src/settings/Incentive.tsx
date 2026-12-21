import { useEffect, useState } from 'react';
import { z } from 'zod';
import { useApp, type App } from '../app/session';
import { Button, Card } from '../ui/kit';
import { field } from '../cash/model';
const policy = z.object({
  enabled: z.boolean(),
  requireSupervisor: z.boolean(),
  limit: z.string().optional(),
  percent: z.string().optional(),
});
export function IncentiveSettings() {
  const { api, session, outlet } = useApp();
  if (!session?.active?.is_owner || !outlet) return null;
  return <Policy key={outlet} api={api} outlet={outlet} />;
}
export function Policy({ api, outlet }: { api: App['api']; outlet: string }) {
  const path = 'sales/' + outlet + '/incentive-policy';
  const [data, set] = useState<z.infer<typeof policy>>();
  const [message, say] = useState('');
  const [busy, lock] = useState(false);
  useEffect(() => {
    let live = true;
    void api(path)
      .then((value) => {
        if (live) set(policy.parse(value));
      })
      .catch(() => {
        if (live) say('Pengaturan insentif tidak tersedia.');
      });
    return () => {
      live = false;
    };
    // Session recreates api on render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path]);
  async function save(f: FormData) {
    lock(true);
    say('');
    try {
      set(
        policy.parse(
          await api(path, {
            enabled: f.has('enabled'),
            requireSupervisor: f.has('requireSupervisor'),
            limit: f.get('limit') || undefined,
            percent: f.get('percent') || undefined,
          }),
        ),
      );
      say('Kebijakan insentif tersimpan.');
    } catch {
      say('Gagal menyimpan. Periksa batas insentif.');
    } finally {
      lock(false);
    }
  }
  return (
    <Card className="grid gap-3 p-5">
      <h2 className="font-bold">Insentif langsung</h2>
      <p className="text-sm">
        Hanya saat pembayaran oleh kasir berizin. Penerima, alasan, dan bukti wajib dicatat.
        Kosongkan batas yang tidak dipakai.
      </p>
      {message && <p role="status">{message}</p>}
      {data ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void save(new FormData(e.currentTarget));
          }}
        >
          <fieldset className="grid gap-4 md:grid-cols-2" disabled={busy}>
            <label>
              <input type="checkbox" name="enabled" defaultChecked={data.enabled} /> Aktifkan
              insentif
            </label>
            <label>
              <input
                type="checkbox"
                name="requireSupervisor"
                defaultChecked={data.requireSupervisor}
              />{' '}
              Wajib persetujuan supervisor
            </label>
            <label>
              Batas nominal (Rp)
              <input
                className={field}
                type="number"
                name="limit"
                min="0"
                defaultValue={data.limit}
              />
            </label>
            <label>
              Batas persentase (%)
              <input
                className={field}
                type="number"
                step="0.0001"
                name="percent"
                min="0"
                max="100"
                defaultValue={data.percent}
              />
            </label>
            <Button>Simpan kebijakan</Button>
          </fieldset>
        </form>
      ) : (
        !message && <p>Memuat…</p>
      )}
    </Card>
  );
}
