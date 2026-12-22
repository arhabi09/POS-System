import { useState, useEffect, useEffectEvent, useRef } from 'react';
import type { AuditResult, AuditCommand, AuditEntry } from '@pos/contracts';
import { Section, Table, muted } from '../purchasing/Shared';
import { field } from '../cash/model';
import { Button } from '../ui/kit';
import { useApp } from './session';
type Filter = Extract<AuditCommand, { type: 'list' }>;

export function Activity() {
  const { session, tr } = useApp();
  const a = session?.active;
  return a?.is_owner ? (
    <Panel key={a.id} />
  ) : (
    <p>{tr('Akses khusus pemilik.', 'Owner access only.')}</p>
  );
}
function Panel() {
  const { api, session, tr } = useApp();
  const locale = tr('id-ID', 'en-US');
  const when = (s: string) => new Date(s).toLocaleString(locale, { timeZone: 'Asia/Jakarta' });
  const tabs = [
    tr('Log aktivitas', 'Activity log'),
    tr('Aturan peringatan', 'Alert rules'),
    tr('Tinjau peringatan', 'Review alerts'),
  ];
  const actionName = (name: string) =>
    (
      ({
        Harga: tr('Harga', 'Price'),
        Anonimisasi: tr('Anonimisasi', 'Anonymization'),
        Ekspor: tr('Ekspor', 'Export'),
      }) as Record<string, string>
    )[name] ?? name;
  const money = (value: string) =>
    tr('Rp', 'IDR ') + Number(value).toLocaleString(locale, { maximumFractionDigits: 4 });
  const verdict = (d: string) =>
    d === 'wajar' ? tr('wajar', 'normal') : tr('tindak lanjut', 'follow up');
  function price(value: unknown) {
    if (
      !value ||
      typeof value !== 'object' ||
      !('price' in value) ||
      typeof value.price !== 'string'
    )
      return '—';
    return (
      <div>
        {money(value.price)}
        {'rules' in value && Array.isArray(value.rules) && value.rules.length > 0 && (
          <details>
            <summary>{tr('Aturan harga', 'Pricing rules')}</summary>
            <pre className="whitespace-pre-wrap break-all">
              {JSON.stringify(value.rules, null, 2)}
            </pre>
          </details>
        )}
      </div>
    );
  }
  const [tab, page] = useState(0),
    [data, set] = useState<AuditResult>(),
    [error, fail] = useState(''),
    [busy, wait] = useState(false),
    [selected, pick] = useState<AuditEntry>(),
    [filter, change] = useState<Filter>({ type: 'list' }),
    [decision, review] = useState(''),
    [note, write] = useState('');
  const seq = useRef(0);
  async function load(f: Filter, action?: AuditCommand) {
    const n = ++seq.current;
    wait(true);
    fail('');
    try {
      if (action) await api('audit', action);
      const v = (await api('audit', f)) as AuditResult;
      if (seq.current === n) {
        set(v);
        change(f);
        pick(v.entries[0]);
        write('');
      }
    } catch (e) {
      if (seq.current === n)
        fail(e instanceof Error ? e.message : tr('Periksa koneksi.', 'Check your connection.'));
    } finally {
      if (seq.current === n) wait(false);
    }
  }
  const init = useEffectEvent(() => {
    void load({ type: 'list' });
  });
  useEffect(() => {
    const t = setTimeout(() => {
      init();
    }, 0);
    return () => {
      clearTimeout(t);
    };
  }, []);
  const alert = data?.alerts.find((a) => a.id === filter.alert);
  const detail = selected && (
    <Section title={actionName(selected.action) + ' · ' + selected.detail}>
      <p>
        {selected.actor} · {selected.device} · {when(selected.at)} WIB
      </p>
      <p>
        {tr('Alasan ·', 'Reason ·')} {selected.reason}
      </p>
      {selected.approver && (
        <p>
          {tr('Disetujui ', 'Approved by ')}
          {selected.approver}
        </p>
      )}
      {selected.action === 'Harga' && (
        <Table
          headers={[tr('Sebelum', 'Before'), tr('Sesudah', 'After')]}
          rows={[[price(selected.prior), price(selected.current_value)]]}
        />
      )}
      <p className={muted + ' break-all'}>
        {tr('Referensi ·', 'Reference ·')} {selected.source}
      </p>
    </Section>
  );
  const log = data && (
    <>
      <Section title={tabs[0] ?? ''}>
        <Table
          headers={[
            tr('Waktu WIB', 'Time WIB'),
            tr('Pengguna', 'User'),
            tr('Aksi', 'Action'),
            tr('Nominal', 'Amount'),
          ]}
          rows={data.entries.map((x) => [
            when(x.at),
            <div key={x.id}>
              {x.actor}
              <p className={muted}>{x.device.split(' · ')[0]}</p>
            </div>,
            <button
              className="text-left font-semibold text-primary break-all"
              key={x.id}
              onClick={() => {
                pick(x);
              }}
            >
              {actionName(x.action)} · {x.detail}
            </button>,
            x.amount === null ? '—' : money(x.amount),
          ])}
        />
        {!data.entries.length && (
          <p>{tr('Tidak ada aktivitas yang cocok.', 'No matching activity.')}</p>
        )}
        {[-100, 100].map((delta) => (
          <Button
            key={delta}
            tone="ghost"
            disabled={delta < 0 ? !filter.offset : data.entries.length < 100}
            onClick={() => {
              void load({ ...filter, offset: (filter.offset ?? 0) + delta });
            }}
          >
            {delta < 0 ? tr('Sebelumnya', 'Previous') : tr('Berikutnya', 'Next')}
          </Button>
        ))}
      </Section>
      {detail}
    </>
  );
  return (
    <fieldset disabled={busy} className="min-w-0 space-y-4 text-sm">
      <h1 className="text-2xl font-bold">{tabs[tab]}</h1>
      <p className={muted}>
        {tr(
          'Riwayat harga, refund dan privasi pelanggan · Catatan tidak bisa dihapus.',
          'Price, refund and customer privacy history · Entries cannot be deleted.',
        )}
      </p>
      <div className="flex flex-wrap gap-2">
        {tabs.map((x, i) => (
          <Button
            key={x}
            tone={tab === i ? 'primary' : 'secondary'}
            onClick={() => {
              page(i);
              void load({ type: 'list' });
            }}
          >
            {x}
            {i === 2
              ? ' (' + String(data?.alerts.filter((a) => !a.decision).length ?? 0) + ')'
              : ''}
          </Button>
        ))}
      </div>
      {busy && <p>{tr('Memuat…', 'Loading…')}</p>}
      {error && <p role="alert">{error}</p>}
      {tab === 0 && (
        <>
          <form
            className="grid gap-2 sm:grid-cols-3 lg:grid-cols-6"
            onSubmit={(e) => {
              e.preventDefault();
              const f = Object.fromEntries([...new FormData(e.currentTarget)].filter(([, v]) => v));
              void load({ type: 'list', ...f });
            }}
          >
            <input type="date" name="day" aria-label={tr('Tanggal', 'Date')} className={field} />
            <input
              name="q"
              className={field}
              placeholder={tr('Pengguna, perangkat, dokumen', 'User, device, document')}
            />
            <select name="outlet" aria-label="Outlet" className={field}>
              <option value="">{tr('Semua outlet', 'All outlets')}</option>
              {session?.active?.outlets.map((o, i) => (
                <option key={o} value={o}>
                  {session.active?.outletNames[i]}
                </option>
              ))}
            </select>
            <select className={field} aria-label={tr('Aksi', 'Action')} name="action">
              <option value="">{tr('Semua aksi', 'All actions')}</option>
              {['Harga', 'Refund', 'Anonimisasi', 'Ekspor'].map((x) => (
                <option key={x} value={x}>
                  {actionName(x)}
                </option>
              ))}
            </select>
            <input
              name="minimum"
              type="number"
              min={0}
              placeholder={tr('Nominal ≥', 'Amount ≥')}
              className={field}
            />
            <Button>{tr('Terapkan', 'Apply')}</Button>
          </form>
          {log}
        </>
      )}
      {tab === 1 && data && (
        <Section title={tr('Refund per shift · per kasir', 'Refunds per shift · per cashier')}>
          <form
            className="grid max-w-sm gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              void load(
                { type: 'list' },
                { type: 'rule', threshold: Number(f.get('threshold')), enabled: f.has('enabled') },
              );
            }}
          >
            <label>
              {tr('Ingatkan jika jumlah refund melebihi', 'Alert when refunds exceed')}
              <input
                name="threshold"
                type="number"
                className={field}
                min={1}
                max={10000}
                required
                defaultValue={data.rule.threshold}
              />
            </label>
            <label>
              <input name="enabled" type="checkbox" defaultChecked={data.rule.enabled} />{' '}
              {tr('Aktif · Notifikasi web', 'Enabled · Web alerts')}
            </label>
            <Button>{tr('Simpan aturan', 'Save rule')}</Button>
          </form>
          <p className={muted}>
            {tr(
              'Aturan void, selisih kas, diskon dan login perangkat baru · Segera hadir',
              'Void, cash variance, discount and new device rules · Coming soon',
            )}
          </p>
        </Section>
      )}
      {tab === 2 && data && (
        <div className="grid gap-4 lg:grid-cols-[1fr_minmax(0,2fr)]">
          <Section title={tr('Peringatan audit', 'Audit alerts')}>
            <select
              aria-label="Status"
              value={decision}
              className={field}
              onChange={(e) => {
                review(e.target.value);
                void load({ type: 'list' });
              }}
            >
              <option value="">{tr('Belum ditinjau', 'Pending')}</option>
              <option value="wajar">{tr('Ditandai wajar', 'Normal')}</option>
              <option value="tindak lanjut">{tr('Ditindaklanjuti', 'Follow up')}</option>
            </select>
            {!data.alerts.some((a) => (a.decision ?? '') === decision) && (
              <p>{tr('Belum ada peringatan.', 'No alerts.')}</p>
            )}
            {data.alerts
              .filter((a) => (a.decision ?? '') === decision)
              .map((a) => (
                <button
                  key={a.id}
                  onClick={() => {
                    void load({ type: 'list', alert: a.id });
                  }}
                  className="block text-left"
                >
                  <strong>
                    {tr('Refund', 'Refunds')} &gt; {a.threshold} {tr('kali per shift', 'per shift')}
                  </strong>
                  <p>
                    {a.actor} · {when(a.at)}
                  </p>
                </button>
              ))}
          </Section>
          {alert && (
            <div className="min-w-0 space-y-4">
              {log}
              <Section title={tr('Hasil tinjauan', 'Review outcome')}>
                {alert.decision ? (
                  <p>
                    {verdict(alert.decision)} · {alert.note}
                  </p>
                ) : (
                  <>
                    <input
                      className={field}
                      value={note}
                      placeholder={tr('Catatan tinjauan', 'Review note')}
                      maxLength={250}
                      onChange={(e) => {
                        write(e.target.value);
                      }}
                    />
                    {(['wajar', 'tindak lanjut'] as const).map((d) => (
                      <Button
                        key={d}
                        disabled={!note.trim()}
                        onClick={() => {
                          void load(
                            { type: 'list' },
                            { type: 'review', id: alert.id, decision: d, note },
                          );
                        }}
                      >
                        {tr('Tandai', 'Mark')} {verdict(d)}
                      </Button>
                    ))}
                  </>
                )}
              </Section>
            </div>
          )}
        </div>
      )}
    </fieldset>
  );
}
