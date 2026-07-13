'use client';

import { useEffect, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Folha, PillStatus, type PillTone } from '@opsck/ui';
import { ApiError, apiFetch } from '@/lib/api';
import { useSession } from '@/lib/session';
import { SelectField, TextField } from '@/components/form';
import { KioskManager } from '@/components/kiosk-manager';
import { NotificationBell } from '@/components/notification-bell';

type Role = 'admin' | 'manager' | 'operator';
type Status = 'active' | 'inactive' | 'invited';

interface TeamUser {
  id: string;
  name: string;
  email: string | null;
  role: Role;
  status: Status;
  hasPin: boolean;
  unitIds: string[];
}
interface PendingInvite {
  id: string;
  email: string;
  role: Role;
  unitIds: string[];
  expiresAt: string;
}

const roleTone: Record<Role, PillTone> = {
  admin: 'conforme',
  manager: 'janela',
  operator: 'neutro',
};

export default function EquipePage() {
  const t = useTranslations('team');
  const router = useRouter();
  const { token, ready, logout } = useSession();
  const qc = useQueryClient();

  useEffect(() => {
    if (ready && !token) router.replace('/entrar');
  }, [ready, token, router]);

  const enabled = ready && !!token;
  const meQ = useQuery({
    queryKey: ['me'],
    enabled,
    queryFn: () => apiFetch<{ role: Role }>('/auth/me', { token }),
  });
  const isAdmin = meQ.data?.role === 'admin';
  const usersQ = useQuery({
    queryKey: ['users'],
    enabled,
    queryFn: () => apiFetch<{ data: TeamUser[] }>('/users', { token }),
  });
  const invitesQ = useQuery({
    queryKey: ['invites'],
    enabled,
    queryFn: () => apiFetch<{ data: PendingInvite[] }>('/invites', { token }),
  });

  const [email, setEmail] = useState('');
  const [role, setRole] = useState<'manager' | 'operator'>('manager');
  const [inviteLink, setInviteLink] = useState<string | null>(null);
  const [inviteError, setInviteError] = useState<string | null>(null);

  const roleLabel = (r: Role) =>
    t(r === 'admin' ? 'roleAdmin' : r === 'manager' ? 'roleManager' : 'roleOperator');
  const buildLink = (inviteToken: string) =>
    `${window.location.origin}/aceitar?token=${inviteToken}`;

  const createInvite = useMutation({
    mutationFn: () =>
      apiFetch<{ id: string; token: string }>('/invites', {
        method: 'POST',
        token,
        body: { email, role, unitIds: [] },
      }),
    onSuccess: (r) => {
      setInviteLink(buildLink(r.token));
      setInviteError(null);
      setEmail('');
      void qc.invalidateQueries({ queryKey: ['invites'] });
    },
    onError: (e) =>
      setInviteError(
        e instanceof ApiError ? (e.problem.title ?? t('inviteError')) : t('inviteError'),
      ),
  });

  const pseudonymize = useMutation({
    mutationFn: (id: string) => apiFetch(`/users/${id}/pseudonymize`, { method: 'POST', token }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['users'] }),
  });

  const resend = useMutation({
    mutationFn: (id: string) =>
      apiFetch<{ token: string }>(`/invites/${id}/resend`, { method: 'POST', token }),
    onSuccess: (r) => setInviteLink(buildLink(r.token)),
  });

  function onInvite(e: FormEvent) {
    e.preventDefault();
    createInvite.mutate();
  }

  if (!ready) return <p className="p-8 text-aco">{t('loading')}</p>;
  if (!token) return null;

  return (
    <main className="mx-auto max-w-4xl px-6 py-10">
      <header className="flex items-center justify-between">
        <div>
          <h1 className="font-display text-3xl font-black uppercase tracking-tight text-tinta">
            {t('title')}
          </h1>
          <p className="mt-1 text-sm text-aco">{t('subtitle')}</p>
        </div>
        <div className="flex items-center gap-2">
          <NotificationBell token={token} />
          <Link
            href="/painel"
            className="rounded-folha border border-aco/30 px-3 py-1.5 text-sm text-tinta hover:bg-loza"
          >
            Painel
          </Link>
          <Link
            href="/fila"
            className="rounded-folha border border-aco/30 px-3 py-1.5 text-sm text-tinta hover:bg-loza"
          >
            Fila
          </Link>
          <Link
            href="/modelos"
            className="rounded-folha border border-aco/30 px-3 py-1.5 text-sm text-tinta hover:bg-loza"
          >
            Modelos
          </Link>
          <Link
            href="/plano"
            className="rounded-folha border border-aco/30 px-3 py-1.5 text-sm text-tinta hover:bg-loza"
          >
            Plano
          </Link>
          <Link
            href="/conta"
            className="rounded-folha border border-aco/30 px-3 py-1.5 text-sm text-tinta hover:bg-loza"
          >
            {t('account')}
          </Link>
          <button
            onClick={logout}
            className="rounded-folha border border-aco/30 px-3 py-1.5 text-sm text-tinta hover:bg-loza"
          >
            {t('logout')}
          </button>
        </div>
      </header>

      <Folha className="mt-6 overflow-hidden">
        {usersQ.isLoading ? (
          <p className="p-5 text-aco">{t('loading')}</p>
        ) : usersQ.isError ? (
          <p className="p-5 text-reprova">{t('loadError')}</p>
        ) : (
          <table className="w-full text-left text-sm">
            <thead className="border-b border-aco/20 font-mono text-xs uppercase tracking-wide text-aco">
              <tr>
                <th className="px-5 py-3">{t('colName')}</th>
                <th className="px-5 py-3">{t('colContact')}</th>
                <th className="px-5 py-3">{t('colRole')}</th>
                {isAdmin ? <th className="px-5 py-3">{t('colActions')}</th> : null}
              </tr>
            </thead>
            <tbody>
              {usersQ.data?.data.map((u) => (
                <tr key={u.id} className="border-b border-aco/10 last:border-0">
                  <td className="px-5 py-3 font-medium text-tinta">{u.name}</td>
                  <td className="px-5 py-3 text-aco">{u.email ?? t('pin')}</td>
                  <td className="px-5 py-3">
                    <PillStatus tone={roleTone[u.role]}>{roleLabel(u.role)}</PillStatus>
                  </td>
                  {isAdmin ? (
                    <td className="px-5 py-3">
                      {/* Pseudonimização de ex-funcionário (RN-J04): só não-admins e não já pseudonimizados. */}
                      {u.role !== 'admin' && !u.name.startsWith('Operador removido') ? (
                        <button
                          onClick={() => {
                            if (window.confirm(t('pseudonymizeConfirm'))) pseudonymize.mutate(u.id);
                          }}
                          disabled={pseudonymize.isPending}
                          className="rounded-folha border border-aco/30 px-2 py-1 text-xs text-tinta hover:bg-azulejo disabled:opacity-50"
                        >
                          {t('pseudonymize')}
                        </button>
                      ) : (
                        <span className="text-xs text-aco">—</span>
                      )}
                    </td>
                  ) : null}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Folha>

      <div className="mt-6 grid gap-6 md:grid-cols-2">
        <Folha className="p-5">
          <h2 className="font-display text-lg font-bold uppercase tracking-wide text-tinta">
            {t('inviteTitle')}
          </h2>
          <form onSubmit={onInvite} className="mt-4 space-y-3">
            <TextField
              label={t('inviteEmail')}
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
            <SelectField
              label={t('inviteRole')}
              value={role}
              onChange={(e) => setRole(e.target.value as 'manager' | 'operator')}
            >
              <option value="manager">{t('roleManager')}</option>
              <option value="operator">{t('roleOperator')}</option>
            </SelectField>
            {inviteError ? <p className="text-sm text-reprova">{inviteError}</p> : null}
            <button
              type="submit"
              disabled={createInvite.isPending}
              className="rounded-folha bg-conforme px-4 py-2 font-medium text-loza hover:opacity-90 disabled:opacity-60"
            >
              {createInvite.isPending ? t('inviteLoading') : t('inviteSubmit')}
            </button>
          </form>
          {inviteLink ? (
            <div className="mt-4 rounded-folha border border-dashed border-aco/40 p-3">
              <p className="text-xs text-aco">{t('inviteLinkLabel')}</p>
              <code className="mt-1 block break-all font-mono text-xs text-tinta">
                {inviteLink}
              </code>
            </div>
          ) : null}
        </Folha>

        <Folha className="p-5">
          <h2 className="font-display text-lg font-bold uppercase tracking-wide text-tinta">
            {t('pendingTitle')}
          </h2>
          {invitesQ.data && invitesQ.data.data.length > 0 ? (
            <ul className="mt-4 space-y-2">
              {invitesQ.data.data.map((inv) => (
                <li key={inv.id} className="flex items-center justify-between gap-2 text-sm">
                  <span className="truncate text-tinta">{inv.email}</span>
                  <span className="flex items-center gap-2">
                    <PillStatus tone={roleTone[inv.role]}>{roleLabel(inv.role)}</PillStatus>
                    <button
                      onClick={() => resend.mutate(inv.id)}
                      disabled={resend.isPending}
                      className="rounded-folha border border-aco/30 px-2 py-1 text-xs text-tinta hover:bg-azulejo disabled:opacity-60"
                    >
                      {t('resend')}
                    </button>
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-4 text-sm text-aco">{t('pendingEmpty')}</p>
          )}
        </Folha>
      </div>

      {/* Modo quiosque (RN-A07, S01.4): parear tablet da loja + login por PIN. */}
      <div className="mt-6">
        <KioskManager token={token} />
      </div>
    </main>
  );
}
