'use client';

import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useQuery } from '@tanstack/react-query';
import { Folha, PillStatus } from '@opsck/ui';
import { apiFetch } from '@/lib/api';
import { useRequireAuth } from '@/lib/use-require-auth';

interface ScheduleRow {
  id: string;
  active: boolean;
  template: string | null;
  unit: string;
  window: string;
  toleranceMinutes: number;
}

export default function AgendamentosPage() {
  const t = useTranslations('schedules');
  const { token, ready } = useRequireAuth();
  const q = useQuery({
    queryKey: ['schedules'],
    enabled: ready && !!token,
    queryFn: () => apiFetch<{ data: ScheduleRow[] }>('/schedules', { token }),
  });

  if (!ready) return <p className="p-8 text-aco">{t('loading')}</p>;
  if (!token) return null;

  return (
    <main className="mx-auto max-w-4xl px-6 py-10">
      <header className="flex items-center justify-between">
        <div>
          <Link href="/modelos" className="text-xs text-aco hover:underline">
            ← Modelos
          </Link>
          <h1 className="mt-1 font-display text-3xl font-black uppercase tracking-tight text-tinta">
            {t('title')}
          </h1>
          <p className="mt-1 text-sm text-aco">{t('subtitle')}</p>
        </div>
        <Link
          href="/agendamentos/novo"
          className="rounded-folha bg-conforme px-4 py-2 font-medium text-loza hover:opacity-90"
        >
          {t('new')}
        </Link>
      </header>

      <div className="mt-6 space-y-3">
        {q.isLoading ? (
          <p className="text-aco">{t('loading')}</p>
        ) : q.isError ? (
          <p className="text-reprova">{t('loadError')}</p>
        ) : q.data && q.data.data.length === 0 ? (
          <Folha className="p-6 text-center text-aco">{t('empty')}</Folha>
        ) : (
          q.data?.data.map((s) => (
            <Folha key={s.id} className="flex items-center justify-between p-4">
              <div>
                <p className="font-medium text-tinta">{s.template ?? '—'}</p>
                <p className="font-mono text-xs text-aco">
                  {s.unit} · {s.window} · ±{s.toleranceMinutes}min
                </p>
              </div>
              {s.active ? (
                <PillStatus tone="conforme">ativo</PillStatus>
              ) : (
                <PillStatus tone="neutro">{t('inactive')}</PillStatus>
              )}
            </Folha>
          ))
        )}
      </div>
    </main>
  );
}
