'use client';

import { appLocale } from '@/lib/locale';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useQuery } from '@tanstack/react-query';
import type { ExecutionStatus } from '@opsck/shared';
import { Folha, PillStatus, type PillTone } from '@opsck/ui';
import { apiFetch } from '@/lib/api';
import { useRequireAuth } from '@/lib/use-require-auth';

interface RecordRow {
  id: string;
  status: ExecutionStatus;
  occurrenceLabel: string | null;
  isAdhoc: boolean;
  template: string;
  windowClosesAt: string;
}

// Histórico = execuções que viraram registro (concluídas ou perdidas).
const RECORD_STATUSES = 'completed,completed_late,missed';

const statusTone: Record<string, PillTone> = {
  completed: 'conforme',
  completed_late: 'janela',
  missed: 'reprova',
};

const day = (iso: string) =>
  new Intl.DateTimeFormat(appLocale(), { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }).format(
    new Date(iso),
  );

export default function RegistrosPage() {
  const t = useTranslations('records');
  const { token, ready } = useRequireAuth();
  const enabled = ready && !!token;

  const q = useQuery({
    queryKey: ['records', RECORD_STATUSES],
    enabled,
    queryFn: () =>
      apiFetch<{ data: RecordRow[] }>(`/executions?status=${RECORD_STATUSES}`, { token }),
  });

  if (!ready) return <p className="p-8 text-aco">{t('loading')}</p>;
  if (!token) return null;

  const rows = q.data?.data ?? [];

  return (
    <main className="mx-auto max-w-3xl px-6 py-10">
      <header>
        <Link href="/equipe" className="text-xs text-aco hover:underline">
          {t('back')}
        </Link>
        <h1 className="mt-1 font-display text-3xl font-black uppercase tracking-tight text-tinta">
          {t('title')}
        </h1>
        <p className="mt-1 text-sm text-aco">{t('subtitle')}</p>
      </header>

      <div className="mt-6 space-y-2">
        {q.isLoading ? (
          <p className="text-aco">{t('loading')}</p>
        ) : q.isError ? (
          <p className="text-reprova">{t('loadError')}</p>
        ) : rows.length === 0 ? (
          <Folha className="p-6 text-center text-aco">{t('empty')}</Folha>
        ) : (
          rows.map((r) => (
            <Link key={r.id} href={`/registros/${r.id}`} className="block">
              <Folha className="flex items-center justify-between p-4 transition-colors hover:bg-loza">
                <div>
                  <p className="font-medium text-tinta">
                    {r.template}
                    {r.isAdhoc ? <span className="ml-2 text-xs uppercase text-aco">· {t('adhoc')}</span> : null}
                  </p>
                  <p className="mt-0.5 font-mono text-xs text-aco">
                    {r.occurrenceLabel ? `${r.occurrenceLabel} · ` : ''}
                    {day(r.windowClosesAt)}
                  </p>
                </div>
                <PillStatus tone={statusTone[r.status] ?? 'neutro'}>
                  {t(`status_${r.status}`)}
                </PillStatus>
              </Folha>
            </Link>
          ))
        )}
      </div>
    </main>
  );
}
