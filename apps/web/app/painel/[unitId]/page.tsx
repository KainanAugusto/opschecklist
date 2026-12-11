'use client';

import { appLocale } from '@/lib/locale';
import Link from 'next/link';
import { useParams, useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useQuery } from '@tanstack/react-query';
import { Folha, PillStatus, type PillTone } from '@opsck/ui';
import { apiFetch } from '@/lib/api';
import { useRequireAuth } from '@/lib/use-require-auth';

interface ExecutionRow {
  id: string;
  template: string;
  occurrenceLabel: string | null;
  status: string;
  isAdhoc: boolean;
  conformity: number | null;
  scheduledDate: string;
  windowClosesAt: string;
}
interface UnitDetail {
  unit: { id: string; name: string };
  period: { from: string; to: string };
  kpis: {
    conformity: number | null;
    punctuality: number | null;
    completed: number;
    completedLate: number;
    missed: number;
    pending: number;
    total: number;
    openIssues: number;
    overdueIssues: number;
  };
  executions: ExecutionRow[];
}

const pct = (v: number | null) => (v === null ? '—' : `${Math.round(v * 100)}%`);
const statusTone: Record<string, PillTone> = {
  completed: 'conforme',
  completed_late: 'janela',
  missed: 'reprova',
  overdue: 'reprova',
  in_progress: 'janela',
  available: 'neutro',
  scheduled: 'neutro',
};
const day = (iso: string) =>
  new Intl.DateTimeFormat(appLocale(), { day: '2-digit', month: '2-digit' }).format(new Date(iso));

export default function PainelUnitPage() {
  const t = useTranslations('dashboard');
  const tRec = useTranslations('records');
  const params = useParams<{ unitId: string }>();
  const search = useSearchParams();
  const { token, ready } = useRequireAuth();
  const enabled = ready && !!token;

  const from = search.get('from');
  const to = search.get('to');
  const sector = search.get('sector');
  const query = new URLSearchParams();
  if (from) query.set('from', from);
  if (to) query.set('to', to);
  if (sector) query.set('sector', sector);

  const q = useQuery({
    queryKey: ['unit-metrics', params.unitId, query.toString()],
    enabled,
    queryFn: () =>
      apiFetch<UnitDetail>(`/metrics/units/${params.unitId}?${query.toString()}`, { token }),
  });

  if (!ready) return <p className="p-8 text-aco">{t('loading')}</p>;
  if (!token) return null;

  const d = q.data;

  return (
    <main className="mx-auto max-w-3xl px-6 py-10">
      <Link href="/painel" className="text-xs text-aco hover:underline">
        {t('unitBack')}
      </Link>

      {q.isLoading ? (
        <p className="mt-6 text-aco">{t('loading')}</p>
      ) : q.isError || !d ? (
        <p className="mt-6 text-reprova">{t('loadError')}</p>
      ) : (
        <>
          <header className="mt-2">
            <h1 className="font-display text-3xl font-black uppercase tracking-tight text-tinta">
              {d.unit.name}
            </h1>
            <p className="mt-1 font-mono text-xs text-aco">
              {t('period')}: {d.period.from} — {d.period.to}
            </p>
          </header>

          <section className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Kpi label={t('kpiConformity')} value={pct(d.kpis.conformity)} />
            <Kpi label={t('kpiPunctuality')} value={pct(d.kpis.punctuality)} />
            <Kpi label={t('kpiOpenIssues')} value={String(d.kpis.openIssues)} />
            <Kpi label={t('kpiOverdueIssues')} value={String(d.kpis.overdueIssues)} />
          </section>
          <p className="mt-2 font-mono text-xs text-aco">
            {d.kpis.completed} {t('completed')} · {d.kpis.completedLate} {t('late')} ·{' '}
            {d.kpis.missed} {t('missedLabel')} · {d.kpis.pending} {t('pending')}
          </p>

          <section className="mt-8">
            <h2 className="font-display text-lg font-bold uppercase tracking-wide text-tinta">
              {t('drilldownTitle')}
            </h2>
            <div className="mt-3 space-y-2">
              {d.executions.length === 0 ? (
                <Folha className="p-6 text-center text-aco">{t('noData')}</Folha>
              ) : (
                d.executions.map((e) => (
                  <Link key={e.id} href={`/registros/${e.id}`} className="block">
                    <Folha className="flex items-center justify-between p-4 transition-colors hover:bg-loza">
                      <div>
                        <p className="font-medium text-tinta">
                          {e.template}
                          {e.isAdhoc ? (
                            <span className="ml-2 text-xs uppercase text-aco">
                              · {tRec('adhoc')}
                            </span>
                          ) : null}
                        </p>
                        <p className="mt-0.5 font-mono text-xs text-aco">
                          {e.occurrenceLabel ? `${e.occurrenceLabel} · ` : ''}
                          {day(e.windowClosesAt)} · {t('conformityShort')} {pct(e.conformity)}
                        </p>
                      </div>
                      <PillStatus tone={statusTone[e.status] ?? 'neutro'}>
                        {tRec(`status_${e.status}`)}
                      </PillStatus>
                    </Folha>
                  </Link>
                ))
              )}
            </div>
          </section>
        </>
      )}
    </main>
  );
}

function Kpi({ label, value }: { label: string; value: string }) {
  return (
    <Folha className="p-3">
      <p className="font-mono text-[10px] uppercase tracking-wide text-aco">{label}</p>
      <p className="mt-1 font-display text-2xl font-black tabular-nums text-tinta">{value}</p>
    </Folha>
  );
}
