import { inventorySchema, type Inventory } from '@pos/contracts';
import { InventoryScreen } from './inventory/screen';
import { Warehouse, Receipt } from 'lucide-react';
import { SalesScreen } from './sales/screen';
import { salesDaySchema, type SalesDay } from '@pos/contracts';
import { catalogSchema, type Catalog } from '@pos/contracts';
import { CatalogScreen } from './catalog/catalog';
import { useState, useEffect, type SubmitEvent } from 'react';
import {
  Store,
  Package,
  Settings2,
  ArrowRight,
  LogOut,
  Users,
  MapPin,
  Mail,
  Plus,
  Building2,
} from 'lucide-react';
import { ThemeStyles } from '@pos/ui-web';
import { readPreferences, PREFERENCE_KEY } from '@pos/constants';
import { sessionSchema, teamSchema, type Session } from '@pos/contracts';
import { z } from 'zod';
import { csrf, refresh, request, RequestError } from './account-api';
import './account.css';

const sessionList = z.array(
  z.object({ id: z.string(), current: z.boolean(), issued_at: z.string() }),
);
const roles = ['Admin', 'Kasir', 'Gudang', 'Akuntan'];
const teamResult = z.object({ members: teamSchema, permissionCodes: z.array(z.string()) });
type Page = 'login' | 'register' | 'verify' | 'home' | 'create' | 'join' | 'team';
function values(event: SubmitEvent<HTMLFormElement>) {
  event.preventDefault();
  return new FormData(event.currentTarget);
}
function text(form: FormData, name: string) {
  const value = form.get(name);
  return typeof value === 'string' ? value : '';
}
function preferences() {
  try {
    return readPreferences(localStorage.getItem(PREFERENCE_KEY));
  } catch {
    return readPreferences(null);
  }
}
function Brand() {
  return (
    <div className="flex items-center gap-3">
      <span className="logo">
        <Store size={21} />
      </span>
      <strong>POS UMKM</strong>
    </div>
  );
}
function Shop() {
  return (
    <svg viewBox="0 0 400 240" aria-hidden="true" className="shop">
      <circle cx="206" cy="129" r="105" fill="var(--pos-bg-surface)" opacity=".55" />
      <circle cx="304" cy="46" r="22" fill="var(--pos-chart-2)" />
      <g stroke="currentColor" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round">
        <path d="M38 212h320M94 104v108h210V104" fill="var(--pos-bg-surface)" />
        <path d="M122 45h154v33H122z" fill="var(--pos-bg-surface)" />
        <path d="M151 61h48m11 0h34" />
        <rect x="115" y="137" width="87" height="53" rx="4" fill="var(--pos-action-secondary)" />
        <path d="M131 169l16-16m-2 22 23-23" opacity=".5" />
        <path fill="var(--pos-action-secondary)" d="M225 212v-75h54v75M237 169v12" />
        {Array.from({ length: 7 }, (_, i) => (
          <path
            key={i}
            transform={`translate(${String(79 + i * 34)} 0)`}
            d={`M${String(21 - i * 6)} 76h28L34 104a17 17 0 0 1-34 0Z`}
            fill={i % 2 === 0 ? 'currentColor' : 'var(--pos-bg-surface)'}
          />
        ))}
        <path d="M68 181q-31-15-24-32 24 5 24 32 4-35 20-31 5 17-20 31" fill="var(--pos-chart-3)" />
        <path d="M48 181h42l-7 31H55Z" fill="var(--pos-chart-2)" />
        <path d="M333 119v16m-8-8h16M64 71v14m-7-7h14" />
      </g>
    </svg>
  );
}
export function Account() {
  const [{ theme, locale }] = useState(preferences);
  const tr = (id: string, en: string) => (locale === 'id' ? id : en);
  const [stock, setStock] = useState<Inventory>();
  const [sales, setSales] = useState<{ data: SalesDay; date: string }>();
  const [catalog, setCatalog] = useState<Catalog>();
  const [session, setSession] = useState<Session>();
  const [page, setPage] = useState<Page>('login');
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(Boolean(csrf()));
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [requestId, setRequestId] = useState(() => crypto.randomUUID());
  const [sessions, setSessions] = useState<z.infer<typeof sessionList>>([]);
  const [team, setTeam] = useState<z.infer<typeof teamResult>>();
  const active = session?.active;
  useEffect(() => {
    const media = matchMedia('(prefers-color-scheme: dark)');
    function sync() {
      document.documentElement.dataset.theme =
        theme === 'system' ? (media.matches ? 'dark' : 'light') : theme;
    }
    document.documentElement.lang = locale;
    sync();
    media.addEventListener('change', sync);
    return () => {
      media.removeEventListener('change', sync);
    };
  }, [theme, locale]);
  function open(next: Page) {
    setStock(undefined);
    setSales(undefined);
    setCatalog(undefined);
    setError('');
    setNotice('');
    setPage(next);
  }
  function enter(next: Session) {
    setTeam(undefined);
    setSessions([]);
    setSession(next);
    open(next.active ? 'home' : 'create');
    setRequestId(crypto.randomUUID());
  }
  useEffect(() => {
    if (!csrf()) return;
    let live = true;
    void refresh()
      .then(
        (next) => {
          if (live) {
            setSession(next);
            setPage(next.active ? 'home' : 'create');
          }
        },
        () => {
          if (live) setSession(undefined);
        },
      )
      .finally(() => {
        if (live) setBusy(false);
      });
    return () => {
      live = false;
    };
  }, []);
  function run(work: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError('');
    setNotice('');
    void work()
      .catch((err: unknown) => {
        if (err instanceof RequestError && err.status === 401 && session) {
          setSession(undefined);
          setTeam(undefined);
          open('login');
        }
        setError(
          err instanceof RequestError
            ? err.message
            : tr('Tidak dapat terhubung. Coba lagi.', 'Connection failed. Please retry.'),
        );
      })
      .finally(() => {
        setBusy(false);
      });
  }
  async function api(path: string, body?: unknown) {
    try {
      return await request(path, body, session?.accessToken);
    } catch (err) {
      if (!(err instanceof RequestError) || err.status !== 401 || !session) throw err;
      const next = await refresh();
      setSession(next);
      if (next.profile.email !== session.profile.email || next.active?.id !== session.active?.id) {
        enter(next);
        throw new RequestError(403, tr('Usaha aktif berubah.', 'Active business changed.'));
      }
      return request(path, body, next.accessToken);
    }
  }
  function submit(event: SubmitEvent<HTMLFormElement>) {
    const form = values(event);
    run(async () => {
      if (page === 'register') {
        await request('identity/otp', { email });
        open('verify');
        return;
      }
      if (page === 'login' || page === 'verify') {
        const fields = { email, password: text(form, 'password') };
        const result =
          page === 'login'
            ? await request('identity/login', fields)
            : await request('identity/register', {
                ...fields,
                name: text(form, 'name'),
                otp: text(form, 'otp'),
              });
        enter(sessionSchema.parse(result));
        return;
      }
      const data =
        page === 'join'
          ? await api('team/accept', { code: text(form, 'code') })
          : await api('workspaces', {
              requestId,
              name: text(form, 'name'),
              outlet: text(form, 'outlet'),
              businessType: text(form, 'businessType'),
              plan: text(form, 'plan'),
            });
      enter(sessionSchema.parse(data));
    });
  }
  const primary = {
    login: tr('Masuk', 'Sign in'),
    register: tr('Kirim kode', 'Send code'),
    verify: tr('Verifikasi dan daftar', 'Verify and register'),
    create: tr('Buat usaha', 'Create business'),
    join: tr('Gabung usaha', 'Join business'),
    team: '',
    home: '',
  };
  const titles = {
    login: tr('Selamat datang', 'Welcome back'),
    register: tr('Buat akun', 'Create an account'),
    verify: tr('Periksa email', 'Check your email'),
    create: tr('Siapkan usaha', 'Set up your business'),
    join: primary.join,
    team: tr('Tim dan hak akses', 'Team and permissions'),
    home: active?.name ?? '',
  };
  const signOut = (all = false) => {
    run(async () => {
      await request('identity/logout', { all });
      setSession(undefined);
      setTeam(undefined);
      open('login');
    });
  };
  const invite = (event: SubmitEvent<HTMLFormElement>) => {
    const form = values(event);
    const el = event.currentTarget;
    run(async () => {
      await api('team/invite', Object.fromEntries(form));
      el.reset();
      setNotice(tr('Undangan dikirim. Berlaku 72 jam.', 'Invitation sent. Valid for 72 hours.'));
    });
  };
  const header = (
    <header>
      <div className="bar">
        <Brand />
        <div className="flex items-center gap-5">
          <a href="/preferences" aria-label={tr('Preferensi', 'Preferences')}>
            <Settings2 size={21} />
          </a>
          {session && (
            <button
              disabled={busy}
              onClick={() => {
                signOut();
              }}
            >
              <LogOut size={17} />
              {tr('Keluar', 'Sign out')}
            </button>
          )}
        </div>
      </div>
    </header>
  );
  if (sales && active)
    return (
      <div className="account">
        <ThemeStyles />
        {header}
        <SalesScreen
          key={active.id}
          active={active}
          initial={sales.data}
          date={sales.date}
          tr={tr}
          close={() => {
            open('home');
          }}
          busy={busy}
          error={error}
          api={api}
          run={run}
        />
      </div>
    );
  if (stock && active)
    return (
      <div className="account">
        <ThemeStyles />
        {header}
        <InventoryScreen
          key={active.id}
          active={active}
          initial={stock}
          tr={tr}
          close={() => {
            open('home');
          }}
          busy={busy}
          error={error}
          api={api}
          run={run}
        />
      </div>
    );
  if (catalog && active)
    return (
      <div className="account">
        <ThemeStyles />
        {header}
        <CatalogScreen
          key={active.id}
          initial={catalog}
          active={active}
          tr={tr}
          close={() => {
            open('home');
          }}
          busy={busy}
          error={error}
          api={api}
          run={run}
        />
      </div>
    );
  return (
    <div className="account">
      <ThemeStyles />
      {header}
      <main className={session ? 'workspace' : 'entry'}>
        {!session && (
          <aside>
            <Shop />
            <h2>{tr('Satu akun untuk semua usaha.', 'One account for every business.')}</h2>
            <p>
              {tr(
                'Atur outlet dan akses tim dari satu tempat.',
                'Manage outlets and team access in one place.',
              )}
            </p>
          </aside>
        )}
        <section>
          {session && page !== 'home' && active && (
            <button
              className="back"
              onClick={() => {
                open('home');
              }}
            >
              ← {active.name}
            </button>
          )}
          <h1>{titles[page]}</h1>
          {session && (
            <p className="mb-5">
              {session.profile.full_name} · {session.profile.email}
            </p>
          )}
          {error && <p role="alert">{error}</p>}
          {notice && <p role="status">{notice}</p>}
          <fieldset disabled={busy}>
            {page !== 'home' && page !== 'team' && (
              <>
                <form key={page} onSubmit={submit}>
                  {!session && (
                    <>
                      <p>
                        {page === 'verify'
                          ? tr(
                              'Masukkan kode 6 digit yang dikirim ke ',
                              'Enter the 6-digit code sent to ',
                            ) + email
                          : page === 'register'
                            ? tr(
                                'Verifikasi email untuk memulai.',
                                'Verify your email to get started.',
                              )
                            : tr(
                                'Masuk ke dashboard usaha Anda.',
                                'Sign in to your business dashboard.',
                              )}
                      </p>
                      {page !== 'verify' ? (
                        <label>
                          Email
                          <input
                            required
                            type="email"
                            autoComplete="email"
                            value={email}
                            onChange={(event) => {
                              setEmail(event.target.value);
                            }}
                            placeholder="nama@contoh.com"
                          />
                        </label>
                      ) : (
                        <>
                          <label>
                            {tr('Kode verifikasi', 'Verification code')}
                            <input
                              name="otp"
                              required
                              autoComplete="one-time-code"
                              inputMode="numeric"
                              pattern="[0-9]{6}"
                              maxLength={6}
                            />
                          </label>
                          <label>
                            {tr('Nama lengkap', 'Full name')}
                            <input name="name" required maxLength={150} autoComplete="name" />
                          </label>
                        </>
                      )}
                      {page !== 'register' && (
                        <label>
                          {tr('Kata sandi', 'Password')}
                          <input
                            name="password"
                            required
                            type="password"
                            autoComplete={page === 'login' ? 'current-password' : 'new-password'}
                            minLength={12}
                            maxLength={128}
                            placeholder={tr('Minimal 12 karakter', 'At least 12 characters')}
                          />
                        </label>
                      )}
                    </>
                  )}
                  {page === 'create' && (
                    <>
                      <label>
                        {tr('Nama usaha', 'Business name')}
                        <input required name="name" maxLength={120} placeholder="Kedai Nusantara" />
                      </label>
                      <label>
                        {tr('Jenis usaha', 'Business type')}
                        <select name="businessType">
                          <option value="retail">Retail</option>
                          <option value="fnb">F&amp;B</option>
                          <option value="hybrid">Retail + F&amp;B</option>
                        </select>
                      </label>
                      <label>
                        {tr('Nama outlet pertama', 'First outlet name')}
                        <input
                          required
                          name="outlet"
                          maxLength={120}
                          defaultValue={tr('Outlet utama', 'Main outlet')}
                        />
                      </label>
                      <label>
                        {tr('Paket · uji coba 14 hari', 'Plan · 14-day trial')}
                        <select name="plan">
                          {['Starter', 'Business', 'Enterprise'].map((plan) => (
                            <option key={plan}>{plan}</option>
                          ))}
                        </select>
                      </label>
                      <p>
                        {tr(
                          'Lokasi Toko dan Gudang dibuat otomatis.',
                          'Store and warehouse locations are created automatically.',
                        )}
                      </p>
                    </>
                  )}
                  {page === 'join' && (
                    <label>
                      {tr('Kode undangan dari email', 'Invitation code from email')}
                      <input required name="code" />
                    </label>
                  )}
                  <button className="primary">
                    {busy ? '…' : primary[page]}
                    <ArrowRight size={18} />
                  </button>
                </form>
                <div className="foot">
                  {page === 'login' && tr('Belum punya akun?', 'New here?')}{' '}
                  <button
                    onClick={() => {
                      open(
                        page === 'login'
                          ? 'register'
                          : page === 'create'
                            ? 'join'
                            : page === 'join'
                              ? 'create'
                              : 'login',
                      );
                    }}
                  >
                    {page === 'login'
                      ? tr('Daftar', 'Register')
                      : page === 'create'
                        ? primary.join
                        : page === 'join'
                          ? primary.create
                          : primary.login}
                  </button>
                  {page === 'verify' && (
                    <button
                      onClick={() => {
                        run(async () => {
                          await request('identity/otp', { email });
                          setNotice(tr('Kode baru dikirim.', 'New code sent.'));
                        });
                      }}
                    >
                      {tr('Kirim ulang', 'Resend')}
                    </button>
                  )}
                </div>
              </>
            )}
            {page === 'home' && active && (
              <div className="stack">
                <label>
                  {tr('Usaha aktif', 'Active business')}
                  <select
                    value={active.id}
                    onChange={(event) => {
                      const id = event.target.value;
                      run(async () => {
                        enter(sessionSchema.parse(await api('workspaces/select', { id })));
                      });
                    }}
                  >
                    {session.workspaces.map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.name}
                      </option>
                    ))}
                  </select>
                </label>
                <div className="summary">
                  <b>
                    <Building2 size={19} />
                    {active.business_type.toUpperCase()} · {active.plan}
                  </b>
                  <b>
                    <MapPin size={19} />
                    {active.outletNames.join(', ') || tr('Tidak ada outlet', 'No outlets')}
                  </b>
                  <b>
                    <Users size={19} />
                    {active.is_primary_owner
                      ? 'Primary Owner'
                      : active.is_owner
                        ? 'Owner'
                        : active.roles.join(', ') || '—'}
                  </b>
                </div>
                {(active.is_owner || active.permissions.includes('products.update')) &&
                  active.outlets.length > 0 && (
                    <button
                      className="primary"
                      onClick={() => {
                        run(async () => {
                          const date = new Intl.DateTimeFormat('en-CA', {
                            timeZone: 'Asia/Jakarta',
                          }).format(new Date());
                          setSales({
                            date,
                            data: salesDaySchema.parse(
                              await api(`sales/${String(active.outlets[0])}?date=${date}`),
                            ),
                          });
                        });
                      }}
                    >
                      <Receipt size={18} />
                      {tr('Penjualan', 'Sales')}
                    </button>
                  )}
                {active.permissions.includes('inventory.read') && active.outlets.length > 0 && (
                  <button
                    className="primary"
                    onClick={() => {
                      run(async () => {
                        setStock(
                          inventorySchema.parse(
                            await api('inventory/' + String(active.outlets[0])),
                          ),
                        );
                      });
                    }}
                  >
                    <Warehouse size={18} />
                    {tr('Inventori & gudang', 'Inventory & warehouse')}
                  </button>
                )}
                {active.permissions.includes('products.read') && (
                  <button
                    className="primary"
                    onClick={() => {
                      run(async () => {
                        setCatalog(catalogSchema.parse(await api('catalog')));
                      });
                    }}
                  >
                    <Package size={18} />
                    {tr('Katalog produk', 'Product catalog')}
                  </button>
                )}
                {active.permissions.includes('staff.manage') && (
                  <button
                    className="primary"
                    onClick={() => {
                      run(async () => {
                        setTeam(teamResult.parse(await api('team')));
                        open('team');
                      });
                    }}
                  >
                    <Users size={18} />
                    {titles.team}
                  </button>
                )}
                {active.is_owner && active.plan !== 'Starter' && (
                  <details>
                    <summary>{tr('Tambah outlet', 'Add outlet')}</summary>
                    <form
                      onSubmit={(event) => {
                        const data = values(event);
                        run(async () => {
                          enter(
                            sessionSchema.parse(await api('outlets', Object.fromEntries(data))),
                          );
                          setNotice(tr('Outlet dibuat.', 'Outlet created.'));
                        });
                      }}
                    >
                      <label>
                        {tr('Nama outlet', 'Outlet name')}
                        <input name="name" required maxLength={120} />
                      </label>
                      <button className="primary">{tr('Tambah outlet', 'Add outlet')}</button>
                    </form>
                  </details>
                )}
                <details>
                  <summary>{tr('Hak akses saya', 'My permissions')}</summary>
                  <p>{active.permissions.join(' · ') || '—'}</p>
                </details>
                <div className="foot">
                  <button
                    onClick={() => {
                      open('create');
                    }}
                  >
                    <Plus size={17} />
                    {primary.create}
                  </button>
                  <button
                    onClick={() => {
                      open('join');
                    }}
                  >
                    <Mail size={17} />
                    {primary.join}
                  </button>
                </div>
                <button
                  onClick={() => {
                    run(async () => {
                      setSessions(sessionList.parse(await api('identity/sessions')));
                    });
                  }}
                >
                  {tr('Lihat sesi aktif', 'View active sessions')}
                </button>
                {sessions.map((item) => (
                  <div className="flex flex-wrap justify-between gap-2" key={item.id}>
                    <span>
                      {new Date(item.issued_at).toLocaleString(locale)} · {item.id.slice(0, 8)}
                    </span>
                    {item.current ? (
                      tr('Sesi ini', 'This session')
                    ) : (
                      <button
                        onClick={() => {
                          run(async () => {
                            await api('identity/revoke', { id: item.id });
                            setSessions(sessions.filter((entry) => entry.id !== item.id));
                          });
                        }}
                      >
                        {tr('Cabut', 'Revoke')}
                      </button>
                    )}
                  </div>
                ))}
                <button
                  onClick={() => {
                    signOut(true);
                  }}
                >
                  {tr('Keluar dari semua perangkat', 'Sign out everywhere')}
                </button>
              </div>
            )}
            {page === 'team' && active && team && (
              <>
                <form onSubmit={invite}>
                  <label>
                    Email
                    <input name="email" type="email" required />
                  </label>
                  <label>
                    {tr('Peran', 'Role')}
                    <select name="role" defaultValue="Kasir">
                      {roles.map((role) => (
                        <option key={role}>{role}</option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Outlet
                    <select required name="outlet">
                      {active.outlets.map((id, index) => (
                        <option key={id} value={id}>
                          {active.outletNames[index]}
                        </option>
                      ))}
                    </select>
                  </label>
                  <button className="primary">
                    <Mail size={17} />
                    {tr('Undang staf', 'Invite staff')}
                  </button>
                </form>
                <hr />
                {team.members.map((m) => (
                  <details key={m.id}>
                    <summary>
                      {m.display_name} · {m.is_owner ? 'Owner' : m.roles.join(', ')}{' '}
                      {m.status === 'suspended' ? '· ' + tr('Ditangguhkan', 'Suspended') : ''}
                    </summary>
                    {!m.is_owner && (
                      <form
                        onSubmit={(event) => {
                          const data = values(event);
                          run(async () => {
                            const overrides = (value: string) =>
                              team.permissionCodes.filter((code) => data.get(code) === value);
                            setTeam(
                              teamResult.parse(
                                await api('team/access', {
                                  id: m.id,
                                  roles: data.getAll('roles'),
                                  outlets: data.getAll('outlets'),
                                  allowed: overrides('allow'),
                                  denied: overrides('deny'),
                                  status: text(data, 'status'),
                                }),
                              ),
                            );
                            setNotice(tr('Hak akses diperbarui.', 'Permissions updated.'));
                          });
                        }}
                      >
                        <label>
                          Status
                          <select name="status" defaultValue={m.status}>
                            <option value="active">{tr('Aktif', 'Active')}</option>
                            <option value="suspended">{tr('Ditangguhkan', 'Suspended')}</option>
                          </select>
                        </label>
                        {roles.map((role) => (
                          <label key={role}>
                            <input
                              type="checkbox"
                              name="roles"
                              value={role}
                              defaultChecked={m.roles.includes(role)}
                            />
                            {role}
                          </label>
                        ))}
                        {active.outlets.map((id, index) => (
                          <label key={id}>
                            <input
                              type="checkbox"
                              name="outlets"
                              value={id}
                              defaultChecked={m.outlets.includes(id)}
                            />
                            {active.outletNames[index]}
                          </label>
                        ))}
                        <details>
                          <summary>{tr('Izin individual', 'Individual permissions')}</summary>
                          {team.permissionCodes.map((code) => (
                            <label key={code}>
                              {code}
                              <select
                                name={code}
                                defaultValue={
                                  m.denied.includes(code)
                                    ? 'deny'
                                    : m.allowed.includes(code)
                                      ? 'allow'
                                      : 'inherit'
                                }
                              >
                                <option value="inherit">{tr('Ikuti peran', 'Inherit')}</option>
                                <option value="allow">{tr('Izinkan', 'Allow')}</option>
                                <option value="deny">{tr('Tolak', 'Deny')}</option>
                              </select>
                            </label>
                          ))}
                        </details>
                        <button className="primary">
                          {tr('Simpan perubahan', 'Save changes')}
                        </button>
                      </form>
                    )}
                  </details>
                ))}
              </>
            )}
          </fieldset>
        </section>
      </main>
    </div>
  );
}
