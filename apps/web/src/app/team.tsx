import { useEffect, useState, type SubmitEvent } from 'react';
import { Mail } from 'lucide-react';
import { z } from 'zod';
import { teamSchema } from '@pos/contracts';
import { Alert } from '../ui/kit';
import { useApp } from './session';

const roles = ['Admin', 'Kasir', 'Gudang', 'Akuntan'];
const teamResult = z.object({ members: teamSchema, permissionCodes: z.array(z.string()) });
function values(event: SubmitEvent<HTMLFormElement>) {
  event.preventDefault();
  return new FormData(event.currentTarget);
}
function text(form: FormData, name: string) {
  const value = form.get(name);
  return typeof value === 'string' ? value : '';
}

/** Undang staf dan atur peran, outlet serta izin individual (dirombak di tahap Staf & Akses). */
export function Team() {
  const { session, api, run, tr, error, notice, setNotice, busy } = useApp();
  const active = session?.active;
  const [team, setTeam] = useState<z.infer<typeof teamResult>>();
  const [failed, setFailed] = useState('');
  useEffect(() => {
    api('team').then(
      (d) => {
        setTeam(teamResult.parse(d));
      },
      (err: unknown) => {
        setFailed(
          err instanceof Error ? err.message : tr('Gagal memuat tim.', 'Failed to load team.'),
        );
      },
    );
    // Dimuat ulang saat usaha aktif berganti.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active?.id]);
  const invite = (event: SubmitEvent<HTMLFormElement>) => {
    const form = values(event);
    const el = event.currentTarget;
    run(async () => {
      await api('team/invite', Object.fromEntries(form));
      el.reset();
      setNotice(tr('Undangan dikirim. Berlaku 72 jam.', 'Invitation sent. Valid for 72 hours.'));
    });
  };
  if (!active) return null;
  return (
    <div className="account legacy">
      <Alert text={failed || error} />
      <Alert text={notice} tone="success" />
      <section>
        <fieldset disabled={busy}>
          {team && (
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
                      <button className="primary">{tr('Simpan perubahan', 'Save changes')}</button>
                    </form>
                  )}
                </details>
              ))}
            </>
          )}
        </fieldset>
      </section>
    </div>
  );
}
