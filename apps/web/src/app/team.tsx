import { useEffect, useState, type SubmitEvent } from 'react';
import { ChevronRight, KeyRound, Mail, UserPlus } from 'lucide-react';
import { z } from 'zod';
import { teamSchema, weakPin, type Team as Members } from '@pos/contracts';
import { Alert, Avatar, Button, Field, Select, cx } from '../ui/kit';
import { Badge, Modal, Table } from '../ui/dialog';
import { PinField } from '../settings/Security';
import { useApp } from './session';

const ROLES = ['Admin', 'Kasir', 'Gudang', 'Akuntan'];
const teamResult = z.object({ members: teamSchema, permissionCodes: z.array(z.string()) });
type Member = Members[number];
type Tab = 'all' | 'active' | 'suspended';

/** Frame "Staf · Anggota" dan "Staf · Detail anggota". */
export function Team() {
  const { session, api, run, tr, error, notice, setNotice, busy } = useApp();
  const active = session?.active;
  const [team, setTeam] = useState<z.infer<typeof teamResult>>();
  const [failed, setFailed] = useState('');
  const [tab, setTab] = useState<Tab>('all');
  const [open, setOpen] = useState<'invite' | 'cashier' | null>(null);
  const [member, setMember] = useState<Member>();
  const load = () =>
    api('team').then(
      (d) => {
        setTeam(teamResult.parse(d));
        setFailed('');
      },
      (err: unknown) => {
        setFailed(
          err instanceof Error ? err.message : tr('Gagal memuat tim.', 'Failed to load team.'),
        );
      },
    );
  useEffect(() => {
    void load();
    // Dimuat ulang saat usaha aktif berganti.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active?.id]);
  if (!active) return null;
  const outletName = (id: string) => active.outletNames[active.outlets.indexOf(id)] ?? id;
  const members = team?.members ?? [];
  const counts = {
    all: members.length,
    active: members.filter((m) => m.status !== 'suspended').length,
    suspended: members.filter((m) => m.status === 'suspended').length,
  };
  const shown = members.filter(
    (m) =>
      tab === 'all' || (tab === 'suspended' ? m.status === 'suspended' : m.status !== 'suspended'),
  );
  const tabs: { key: Tab | 'invites'; label: string; count?: number }[] = [
    { key: 'all', label: tr('Semua', 'All'), count: counts.all },
    { key: 'active', label: tr('Aktif', 'Active'), count: counts.active },
    { key: 'suspended', label: tr('Ditangguhkan', 'Suspended'), count: counts.suspended },
    { key: 'invites', label: tr('Undangan', 'Invitations') },
  ];
  return (
    <>
      <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
        <div className="grid gap-1.5">
          <p className="flex items-center gap-1.5 text-xs font-medium text-[var(--pos-text-muted)]">
            {tr('Staf & Akses', 'Staff & Access')} <ChevronRight size={12} />
            <span className="text-[var(--pos-text-secondary)]">{tr('Anggota', 'Members')}</span>
          </p>
          <h1 className="text-[26px] font-bold">{tr('Anggota', 'Members')}</h1>
          <p className="text-sm text-[var(--pos-text-secondary)]">
            {tr(`${String(members.length)} anggota`, `${String(members.length)} members`)}
          </p>
        </div>
        <div className="flex gap-2.5">
          <Button
            tone="secondary"
            icon={UserPlus}
            onClick={() => {
              setOpen('cashier');
            }}
          >
            {tr('Tambah kasir lokal', 'Add local cashier')}
          </Button>
          <Button
            icon={Mail}
            onClick={() => {
              setOpen('invite');
            }}
          >
            {tr('Undang anggota', 'Invite member')}
          </Button>
        </div>
      </div>
      <Alert text={failed || error} />
      <Alert text={notice} tone="success" />
      <div
        role="tablist"
        className="mb-4 flex overflow-x-auto border-b border-[var(--pos-border-default)]"
      >
        {tabs.map((t) => {
          const soon = t.count === undefined;
          const on = tab === t.key;
          return (
            <button
              key={t.key}
              type="button"
              role="tab"
              aria-selected={on}
              disabled={soon}
              title={
                soon ? tr('Daftar undangan segera hadir', 'Invitation list coming soon') : undefined
              }
              onClick={() => {
                setTab(t.key as Tab);
              }}
              className={cx(
                '-mb-px flex items-center gap-1.5 border-b-2 px-3.5 py-2.5 text-sm whitespace-nowrap',
                on
                  ? 'border-[var(--pos-action-primary)] font-bold text-[var(--pos-action-primary)]'
                  : 'border-transparent font-medium text-[var(--pos-text-secondary)]',
                soon && 'opacity-50',
              )}
            >
              {t.label}
              {!soon && (
                <span className="rounded-full bg-[var(--pos-bg-subtle)] px-1.5 text-[11px] font-bold">
                  {t.count}
                </span>
              )}
            </button>
          );
        })}
      </div>
      <Table
        head={[
          { label: tr('Nama', 'Name') },
          { label: tr('Peran', 'Role') },
          { label: 'Outlet' },
          { label: 'Status' },
          { label: '' },
        ]}
      >
        {shown.map((m) => (
          <tr
            key={m.id}
            onClick={() => {
              if (!m.is_owner) setMember(m);
            }}
            className={cx(!m.is_owner && 'cursor-pointer hover:bg-[var(--pos-bg-subtle)]')}
          >
            <td>
              <span className="flex items-center gap-3">
                <Avatar name={m.display_name} />
                <span className="grid text-left">
                  {m.is_owner ? (
                    <span className="font-semibold">{m.display_name}</span>
                  ) : (
                    <button
                      type="button"
                      className="text-left font-semibold hover:underline"
                      aria-label={`${m.display_name}, ${tr('ubah akses', 'edit access')}`}
                    >
                      {m.display_name}
                    </button>
                  )}
                  <span className="text-xs text-[var(--pos-text-muted)]">
                    {m.local ? tr('Kasir lokal', 'Local cashier') : (m.email ?? '—')}
                  </span>
                </span>
              </span>
            </td>
            <td>
              {m.is_owner ? (
                <Badge tone="info" label="Owner" />
              ) : (
                <span className="flex flex-wrap gap-1">
                  {m.roles.length
                    ? m.roles.map((r) => <Badge key={r} tone="offline" label={r} />)
                    : '—'}
                </span>
              )}
            </td>
            <td className="font-medium">
              {m.is_owner ? tr('Semua', 'All') : m.outlets.map(outletName).join(', ') || '—'}
            </td>
            <td>
              {m.status === 'suspended' ? (
                <Badge tone="danger" label={tr('Ditangguhkan', 'Suspended')} />
              ) : (
                <Badge tone="success" label={tr('Aktif', 'Active')} />
              )}
            </td>
            <td className="text-right">
              {!m.is_owner && (
                <ChevronRight size={18} className="inline text-[var(--pos-text-secondary)]" />
              )}
            </td>
          </tr>
        ))}
        {!team && !failed && (
          <tr>
            <td colSpan={5} className="text-center text-[var(--pos-text-secondary)]">
              {tr('Memuat anggota…', 'Loading members…')}
            </td>
          </tr>
        )}
        {team && !shown.length && (
          <tr>
            <td colSpan={5} className="text-center text-[var(--pos-text-secondary)]">
              {tr('Belum ada anggota di daftar ini.', 'No members in this list.')}
            </td>
          </tr>
        )}
      </Table>
      <Modal
        open={open === 'invite'}
        title={tr('Undang anggota', 'Invite member')}
        onClose={() => {
          setOpen(null);
        }}
      >
        <form
          className="grid gap-4"
          onSubmit={(e: SubmitEvent<HTMLFormElement>) => {
            e.preventDefault();
            const el = e.currentTarget;
            const form = Object.fromEntries(new FormData(el));
            run(async () => {
              await api('team/invite', form);
              el.reset();
              setOpen(null);
              setNotice(
                tr('Undangan dikirim. Berlaku 72 jam.', 'Invitation sent. Valid for 72 hours.'),
              );
            });
          }}
        >
          <Field label="Email" name="email" type="email" required height={44} />
          <Select label={tr('Peran', 'Role')} name="role" defaultValue="Kasir" height={44}>
            {ROLES.map((r) => (
              <option key={r}>{r}</option>
            ))}
          </Select>
          <Select label="Outlet" name="outlet" required height={44}>
            {active.outlets.map((id, i) => (
              <option key={id} value={id}>
                {active.outletNames[i]}
              </option>
            ))}
          </Select>
          <Alert text={error} />
          <Button icon={Mail} busy={busy}>
            {tr('Kirim undangan', 'Send invitation')}
          </Button>
        </form>
      </Modal>
      <Modal
        open={open === 'cashier'}
        title={tr('Kasir lokal (tanpa email)', 'Local cashier (no email)')}
        onClose={() => {
          setOpen(null);
        }}
      >
        <form
          className="grid gap-4"
          onSubmit={(e: SubmitEvent<HTMLFormElement>) => {
            e.preventDefault();
            const el = e.currentTarget;
            const f = new FormData(el);
            const get = (k: string) =>
              (() => {
                const v = f.get(k);
                return typeof v === 'string' ? v : '';
              })().trim();
            run(async () => {
              await api('identity/cashiers', {
                oid: get('oid'),
                name: get('name'),
                code: get('code').toUpperCase(),
                pin: get('pin'),
              });
              el.reset();
              setOpen(null);
              await load();
              setNotice(
                tr(
                  'Kasir lokal tersimpan. Masuk di aplikasi kasir dengan kode dan PIN.',
                  'Local cashier saved. Sign in on the register with the code and PIN.',
                ),
              );
            });
          }}
        >
          <Field
            label={tr('Nama kasir', 'Cashier name')}
            name="name"
            required
            maxLength={60}
            height={44}
          />
          <Field
            label={tr('Kode karyawan', 'Employee code')}
            name="code"
            required
            maxLength={20}
            pattern="[A-Za-z0-9_\-]{2,20}"
            height={44}
          />
          <Field
            label={tr('PIN 6 digit', '6-digit PIN')}
            name="pin"
            type="password"
            inputMode="numeric"
            required
            pattern="\d{6}"
            maxLength={6}
            height={44}
          />
          <Select label="Outlet" name="oid" required height={44}>
            {active.outlets.map((id, i) => (
              <option key={id} value={id}>
                {active.outletNames[i]}
              </option>
            ))}
          </Select>
          <Alert text={error} />
          <Button icon={UserPlus} busy={busy}>
            {tr('Simpan kasir', 'Save cashier')}
          </Button>
        </form>
      </Modal>
      {member && team && (
        <Modal
          open
          wide
          title={member.display_name}
          onClose={() => {
            setMember(undefined);
          }}
        >
          <Access
            member={member}
            codes={team.permissionCodes}
            outlets={active.outlets.map((id, i) => ({ id, name: active.outletNames[i] ?? id }))}
            onSaved={(next) => {
              setTeam(next);
              setMember(undefined);
            }}
          />
          {member.pin && (
            <CashierPin
              id={member.id}
              pin={member.pin}
              onSaved={(next) => {
                setTeam(next);
                setMember(undefined);
              }}
            />
          )}
        </Modal>
      )}
    </>
  );
}

/** Isi "Staf · Detail anggota": status, peran, outlet dan izin individual. */
function Access({
  member: m,
  codes,
  outlets,
  onSaved,
}: {
  member: Member;
  codes: string[];
  outlets: { id: string; name: string }[];
  onSaved: (next: z.infer<typeof teamResult>) => void;
}) {
  const { tr, api, run, busy, setNotice, error } = useApp();
  const box = 'flex items-center gap-2 text-sm font-medium';
  return (
    <form
      className="grid gap-5"
      onSubmit={(e: SubmitEvent<HTMLFormElement>) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        const overrides = (value: string) => codes.filter((code) => data.get(code) === value);
        run(async () => {
          onSaved(
            teamResult.parse(
              await api('team/access', {
                id: m.id,
                roles: data.getAll('roles'),
                outlets: data.getAll('outlets'),
                allowed: overrides('allow'),
                denied: overrides('deny'),
                status: data.get('status') === 'suspended' ? 'suspended' : 'active',
              }),
            ),
          );
          setNotice(tr('Hak akses diperbarui.', 'Permissions updated.'));
        });
      }}
    >
      <Select label="Status" name="status" defaultValue={m.status} height={44}>
        <option value="active">{tr('Aktif', 'Active')}</option>
        <option value="suspended">{tr('Ditangguhkan', 'Suspended')}</option>
      </Select>
      <fieldset className="grid gap-2">
        <legend className="mb-2 text-[13px] font-semibold">{tr('Peran', 'Roles')}</legend>
        <div className="flex flex-wrap gap-4">
          {ROLES.map((role) => (
            <label key={role} className={box}>
              <input
                type="checkbox"
                name="roles"
                value={role}
                defaultChecked={m.roles.includes(role)}
                className="size-4 accent-[var(--pos-action-primary)]"
              />
              {role}
            </label>
          ))}
        </div>
      </fieldset>
      <fieldset className="grid gap-2">
        <legend className="mb-2 text-[13px] font-semibold">Outlet</legend>
        <div className="flex flex-wrap gap-4">
          {outlets.map((o) => (
            <label key={o.id} className={box}>
              <input
                type="checkbox"
                name="outlets"
                value={o.id}
                defaultChecked={m.outlets.includes(o.id)}
                className="size-4 accent-[var(--pos-action-primary)]"
              />
              {o.name}
            </label>
          ))}
        </div>
      </fieldset>
      <details className="rounded-[var(--pos-radius-md)] border border-[var(--pos-border-default)] p-4">
        <summary className="cursor-pointer text-sm font-semibold text-[var(--pos-action-primary)]">
          {tr('Izin individual', 'Individual permissions')}
        </summary>
        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          {codes.map((code) => (
            <label key={code} className="flex items-center justify-between gap-2 text-[13px]">
              <span className="font-mono">{code}</span>
              <select
                name={code}
                defaultValue={
                  m.denied.includes(code) ? 'deny' : m.allowed.includes(code) ? 'allow' : 'inherit'
                }
                className="h-9 rounded-[var(--pos-radius-md)] border border-[var(--pos-border-strong)] bg-[var(--pos-bg-surface)] px-2 text-[13px]"
              >
                <option value="inherit">{tr('Ikuti peran', 'Inherit')}</option>
                <option value="allow">{tr('Izinkan', 'Allow')}</option>
                <option value="deny">{tr('Tolak', 'Deny')}</option>
              </select>
            </label>
          ))}
        </div>
      </details>
      <Alert text={error} />
      <div className="flex justify-end">
        <Button busy={busy}>{tr('Simpan perubahan', 'Save changes')}</Button>
      </div>
    </form>
  );
}

/** Kartu "PIN kasir & persetujuan" pada "Staf · Detail anggota". Hanya pemilik yang dapat mengganti. */
function CashierPin({
  id,
  pin: state,
  onSaved,
}: {
  id: string;
  pin: NonNullable<Member['pin']>;
  onSaved: (next: z.infer<typeof teamResult>) => void;
}) {
  const { tr, api, run, busy, setNotice, prefs, session } = useApp();
  const [open, setOpen] = useState(false);
  const [pin, setPin] = useState('');
  const weak = pin.length === 6 && weakPin(pin);
  const row = 'flex items-center justify-between gap-3 text-sm';
  const key = 'font-medium text-[var(--pos-text-secondary)]';
  return (
    <section className="grid gap-3 rounded-[var(--pos-radius-lg)] border border-[var(--pos-border-default)] p-5">
      <h3 className="text-base font-bold">{tr('PIN kasir & persetujuan', 'Cashier PIN')}</h3>
      <div className={row}>
        <span className={key}>{tr('Kode karyawan', 'Employee code')}</span>
        <span className="font-semibold">{state.code}</span>
      </div>
      <div className={row}>
        <span className={key}>{tr('PIN dibuat', 'PIN set on')}</span>
        <span className="font-semibold">
          {state.changed
            ? new Date(state.changed).toLocaleDateString(
                prefs.locale === 'id' ? 'id-ID' : 'en-GB',
                { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Jakarta' },
              )
            : '—'}
        </span>
      </div>
      <div className={row}>
        <span className={key}>{tr('Gagal berturut-turut', 'Failed in a row')}</span>
        <span className="flex items-center gap-2 font-semibold">
          {state.locked && <Badge tone="danger" label={tr('Terkunci', 'Locked')} />}
          {state.failures}
        </span>
      </div>
      {!session?.active?.is_owner ? (
        <p className="text-xs text-[var(--pos-text-muted)]">
          {tr('Hanya pemilik yang dapat mengganti PIN.', 'Only the owner can change the PIN.')}
        </p>
      ) : !open ? (
        <Button
          type="button"
          tone="secondary"
          block
          icon={KeyRound}
          onClick={() => {
            setOpen(true);
          }}
        >
          Reset PIN
        </Button>
      ) : (
        <form
          className="grid gap-3"
          onSubmit={(e: SubmitEvent<HTMLFormElement>) => {
            e.preventDefault();
            run(async () => {
              onSaved(teamResult.parse(await api('team/pin', { id, pin })));
              setNotice(tr('PIN kasir diganti.', 'Cashier PIN changed.'));
            });
          }}
        >
          <PinField value={pin} onChange={setPin} weak={weak} />
          <Button icon={KeyRound} busy={busy} disabled={!/^\d{6}$/.test(pin) || weak}>
            {tr('Simpan PIN', 'Save PIN')}
          </Button>
        </form>
      )}
      <p className="text-xs text-[var(--pos-text-muted)]">
        {tr(
          'Sampaikan PIN baru langsung ke kasir. Perangkat yang sedang offline masih menerima PIN lama sampai 24 jam.',
          'Tell the cashier the new PIN in person. A device that is offline still accepts the old PIN for up to 24 hours.',
        )}
      </p>
    </section>
  );
}
