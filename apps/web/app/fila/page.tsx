'use client';

import { appLocale } from '@/lib/locale';
import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ExecutionStatus } from '@opsck/shared';
import { Folha, PillStatus, type PillTone } from '@opsck/ui';
import { apiFetch } from '@/lib/api';
import { useRequireAuth } from '@/lib/use-require-auth';
import { runSyncMutation } from '@/lib/sync/mutate';
import { NotificationBell } from '@/components/notification-bell';

interface ExecutionRow {
  id: string;
  status: ExecutionStatus;
  occurrenceLabel: string | null;
  isAdhoc: boolean;
  template: string;
  windowOpensAt: string;
  windowClosesAt: string;
  expiresAt: string;
  assignedUser: { id: string; name: string } | null;
}

interface Me {
  user: { id: string; name: string };
  role: 'admin' | 'manager' | 'operator';
}

// Só a fila ativa do turno: disponível, em andamento, atrasada (ordem do servidor
// já é por urgência de janela). Concluídas/perdidas ficam para o histórico (S06.2).
const QUEUE_STATUSES = 'available,in_progress,overdue';

const statusTone: Record<string, PillTone> = {
  available: 'neutro',
  in_progress: 'janela',
  overdue: 'reprova',
};

const hhmm = (iso: string) =>
  new Intl.DateTimeFormat(appLocale(), { hour: '2-digit', minute: '2-digit' }).format(new Date(iso));

export default function FilaPage() {
  const t = useTranslations('queue');
  const router = useRouter();
  const { token, ready } = useRequireAuth();
  const qc = useQueryClient();
  const [notice, setNotice] = useState<string | null>(null);

  const enabled = ready && !!token;

  const meQ = useQuery({
    queryKey: ['me'],
    enabled,
    queryFn: () => apiFetch<Me>('/auth/me', { token }),
  });

  const execsQ = useQuery({
    queryKey: ['executions', QUEUE_STATUSES],
    enabled,
    queryFn: () =>
      apiFetch<{ data: ExecutionRow[] }>(`/executions?status=${QUEUE_STATUSES}`, { token }),
  });

  const refresh = () => qc.invalidateQueries({ queryKey: ['executions', QUEUE_STATUSES] });

  const claim = useMutation({
    mutationFn: (id: string) => runSyncMutation('execution.claim', { execution_id: id }, token),
    onSuccess: (out, id) => {
      if (out.status === 'rejected') {
        setNotice(t('conflict'));
        void refresh();
        return;
      }
      // Assumida → vai direto executar (doc 07 §4: assumir e começar).
      router.push(`/fila/${id}`);
    },
  });
  const release = useMutation({
    mutationFn: (id: string) => runSyncMutation('execution.release', { execution_id: id }, token),
    onSuccess: () => {
      setNotice(null);
      void refresh();
    },
  });

  if (!ready) return <p className="p-8 text-aco">{t('loading')}</p>;
  if (!token) return null;

  const meId = meQ.data?.user.id;
  const canStartAdhoc = meQ.data?.role === 'admin' || meQ.data?.role === 'manager';
  const rows = execsQ.data?.data ?? [];
  const pending = claim.isPending || release.isPending;

  return (
    <main className="mx-auto max-w-md px-4 py-8">
      <header className="flex items-start justify-between gap-3">
        <div>
          <Link href="/equipe" className="text-xs text-aco hover:underline">
            {t('back')}
          </Link>
          <h1 className="mt-1 font-display text-3xl font-black uppercase tracking-tight text-tinta">
            {t('title')}
          </h1>
          <p className="mt-1 text-sm text-aco">{t('subtitle')}</p>
        </div>
        <div className="flex shrink-0 flex-col items-end gap-2">
          <div className="flex items-center gap-2">
            <NotificationBell token={token} />
            <Link
              href="/nao-conformidades"
              className="rounded-folha border border-aco/30 px-3 py-1.5 text-sm text-tinta hover:bg-loza"
            >
              {t('issues')}
            </Link>
          </div>
          {canStartAdhoc ? (
            <>
              <Link
                href="/avulsa"
                className="rounded-folha border border-aco/30 px-3 py-1.5 text-sm text-tinta hover:bg-loza"
              >
                {t('startAdhoc')}
              </Link>
              <Link href="/registros" className="text-xs text-aco hover:underline">
                {t('records')}
              </Link>
            </>
          ) : null}
        </div>
      </header>

      {notice ? (
        <p className="mt-4 rounded-folha bg-janela/15 px-4 py-3 text-sm text-janela" role="status">
          {notice}
        </p>
      ) : null}

      <div className="mt-6 space-y-4">
        {execsQ.isLoading ? (
          <p className="text-aco">{t('loading')}</p>
        ) : execsQ.isError ? (
          <p className="text-reprova">{t('loadError')}</p>
        ) : rows.length === 0 ? (
          <Folha className="p-8 text-center">
            <p className="font-display text-2xl font-black uppercase tracking-tight text-conforme">
              ✓ {t('empty')}
            </p>
            <p className="mt-2 text-sm text-aco">{t('emptyHint')}</p>
          </Folha>
        ) : (
          rows.map((e) => {
            const mine = e.assignedUser?.id != null && e.assignedUser.id === meId;
            const takenByOther = e.assignedUser != null && !mine;
            const claimable = e.assignedUser == null; // disponível ou atrasada sem dono
            return (
              <Folha key={e.id} className="p-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    {e.occurrenceLabel ? (
                      <p className="font-display text-xs font-bold uppercase tracking-wider text-aco">
                        {e.occurrenceLabel}
                      </p>
                    ) : null}
                    <p className="mt-0.5 font-medium text-tinta">{e.template}</p>
                    <p className="mt-1 font-mono text-xs text-aco">
                      {t('until', { time: hhmm(e.windowClosesAt) })}
                    </p>
                  </div>
                  <span className="flex shrink-0 flex-col items-end gap-1">
                    <PillStatus tone={statusTone[e.status] ?? 'neutro'}>
                      {t(`status_${e.status}`)}
                    </PillStatus>
                    {e.isAdhoc ? <PillStatus tone="neutro">{t('adhoc')}</PillStatus> : null}
                  </span>
                </div>

                <div className="mt-4">
                  {claimable ? (
                    <button
                      onClick={() => claim.mutate(e.id)}
                      disabled={pending}
                      className="min-h-[48px] w-full rounded-folha bg-conforme px-4 text-lg font-medium text-loza hover:opacity-90 disabled:opacity-60"
                    >
                      {t('assume')}
                    </button>
                  ) : mine ? (
                    <div className="grid grid-cols-3 gap-2">
                      <Link
                        href={`/fila/${e.id}`}
                        className="col-span-2 flex min-h-[48px] items-center justify-center rounded-folha bg-conforme px-4 text-lg font-medium text-loza hover:opacity-90"
                      >
                        {t('continue')}
                      </Link>
                      <button
                        onClick={() => release.mutate(e.id)}
                        disabled={pending}
                        className="min-h-[48px] rounded-folha border border-aco/30 px-2 text-base font-medium text-tinta hover:bg-loza disabled:opacity-60"
                      >
                        {t('release')}
                      </button>
                    </div>
                  ) : takenByOther ? (
                    <p className="py-2 text-center text-sm text-aco">
                      {t('withUser', { name: e.assignedUser?.name ?? '' })}
                    </p>
                  ) : null}
                </div>
              </Folha>
            );
          })
        )}
      </div>
    </main>
  );
}
