'use client';

import { appLocale } from '@/lib/locale';
import { useState } from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useQuery } from '@tanstack/react-query';
import { Folha, PillStatus, type PillTone } from '@opsck/ui';
import { apiFetch } from '@/lib/api';
import { useRequireAuth } from '@/lib/use-require-auth';

interface Me {
  role: 'admin' | 'manager' | 'operator';
}
interface IssueRow {
  id: string;
  severity: 'critical' | 'normal';
  status: 'open' | 'in_progress' | 'resolved' | 'verified' | 'cancelled';
  title: string;
  unit: { id: string; name: string };
  assignedTo: { id: string; name: string } | null;
  dueAt: string | null;
  overdue: boolean;
  createdAt: string;
}

const statusTone: Record<IssueRow['status'], PillTone> = {
  open: 'reprova',
  in_progress: 'janela',
  resolved: 'conforme',
  verified: 'conforme',
  cancelled: 'neutro',
};

const shortDate = (iso: string) =>
  new Intl.DateTimeFormat(appLocale(), { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }).format(
    new Date(iso),
  );

export default function NaoConformidadesPage() {
  const t = useTranslations('issues');
  const { token, ready } = useRequireAuth();
  const enabled = ready && !!token;
  const [tab, setTab] = useState<'all' | 'overdue'>('all');

  const meQ = useQuery({ queryKey: ['me'], enabled, queryFn: () => apiFetch<Me>('/auth/me', { token }) });
  const isOperator = meQ.data?.role === 'operator';

  const issuesQ = useQuery({
    queryKey: ['issues', tab],
    enabled,
    queryFn: () =>
      apiFetch<{ data: IssueRow[] }>(`/issues${tab === 'overdue' ? '?overdue=true' : ''}`, { token }),
  });

  if (!ready) return <p className="p-8 text-aco">{t('loading')}</p>;
  if (!token) return null;

  const issues = issuesQ.data?.data ?? [];

  return (
    <main className="mx-auto max-w-3xl px-6 py-10">
      <header>
        <Link href="/fila" className="text-xs text-aco hover:underline">
          {t('back')}
        </Link>
        <h1 className="mt-1 font-display text-3xl font-black uppercase tracking-tight text-tinta">
          {isOperator ? t('titleMine') : t('title')}
        </h1>
        <p className="mt-1 text-sm text-aco">{isOperator ? t('subtitleMine') : t('subtitle')}</p>
      </header>

      <div className="mt-5 flex gap-2">
        {(['all', 'overdue'] as const).map((k) => (
          <button
            key={k}
            onClick={() => setTab(k)}
            className={`rounded-pill px-4 py-1.5 text-sm font-medium ${
              tab === k ? 'bg-tinta text-loza' : 'border border-aco/30 text-tinta hover:bg-loza'
            }`}
          >
            {t(`tab_${k}`)}
          </button>
        ))}
      </div>

      {issuesQ.isLoading ? (
        <p className="mt-6 text-aco">{t('loading')}</p>
      ) : issuesQ.isError ? (
        <p className="mt-6 text-reprova">{t('loadError')}</p>
      ) : issues.length === 0 ? (
        <Folha className="mt-6 p-8 text-center text-sm text-aco">{t('empty')}</Folha>
      ) : (
        <ul className="mt-6 space-y-2">
          {issues.map((i) => (
            <li key={i.id}>
              <Link href={`/nao-conformidades/${i.id}`} className="block">
                <Folha
                  className={`p-4 transition-colors hover:bg-loza ${
                    i.overdue ? 'border-l-4 border-reprova' : ''
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <span className="min-w-0">
                      <span className="font-medium text-tinta">{i.title}</span>
                      <span className="mt-1 block text-xs text-aco">
                        {i.unit.name}
                        {i.assignedTo ? ` · ${t('assignedTo', { name: i.assignedTo.name })}` : ''}
                        {i.dueAt ? ` · ${t('due', { date: shortDate(i.dueAt) })}` : ''}
                      </span>
                    </span>
                    <span className="flex shrink-0 flex-col items-end gap-1">
                      {i.severity === 'critical' ? (
                        <PillStatus tone="reprova">{t('critical')}</PillStatus>
                      ) : (
                        <PillStatus tone="neutro">{t('normal')}</PillStatus>
                      )}
                      <PillStatus tone={i.overdue ? 'reprova' : statusTone[i.status]}>
                        {i.overdue ? t('overdue') : t(`status_${i.status}`)}
                      </PillStatus>
                    </span>
                  </div>
                </Folha>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
