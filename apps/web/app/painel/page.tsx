'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useQuery } from '@tanstack/react-query';
import { Folha, PillStatus, type PillTone } from '@opsck/ui';
import { ApiError, apiFetch, downloadFile } from '@/lib/api';
import { useSession } from '@/lib/session';
import { SelectField, TextField } from '@/components/form';
import { NotificationBell } from '@/components/notification-bell';
import { OnboardingCard } from '@/components/onboarding-card';

interface UnitMetrics {
  unitId: string;
  unitName: string;
  conformity: number | null;
  punctuality: number | null;
  completed: number;
  completedLate: number;
  missed: number;
  pending: number;
  total: number;
  openIssues: number;
  overdueIssues: number;
}
interface Overview {
  period: { from: string; to: string };
  totals: Omit<UnitMetrics, 'unitId' | 'unitName'>;
  units: UnitMetrics[];
}
interface UnitOption {
  id: string;
  name: string;
  sectors: { id: string; name: string }[];
}
interface Me {
  role: 'admin' | 'manager' | 'operator';
}
interface ReportSummary {
  id: string;
  status: 'pending' | 'ready' | 'failed';
  filename: string | null;
  download: string | null;
}

const pct = (v: number | null) => (v === null ? '—' : `${Math.round(v * 100)}%`);
const daysAgo = (n: number) => new Date(Date.now() - n * 86400000).toISOString().slice(0, 10);

/** Tom da conformidade: verde ≥90, âmbar ≥70, vermelho abaixo. */
function confTone(v: number | null): PillTone {
  if (v === null) return 'neutro';
  if (v >= 0.9) return 'conforme';
  if (v >= 0.7) return 'janela';
  return 'reprova';
}

export default function PainelPage() {
  const t = useTranslations('dashboard');
  const tr = useTranslations('reports');
  const tTeam = useTranslations('team');
  const router = useRouter();
  const { token, ready, logout } = useSession();
  const enabled = ready && !!token;

  const [from, setFrom] = useState(daysAgo(29));
  const [to, setTo] = useState(daysAgo(0));
  const [unitId, setUnitId] = useState('');
  const [sectorId, setSectorId] = useState('');
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);

  useEffect(() => {
    if (ready && !token) router.replace('/entrar');
  }, [ready, token, router]);

  const meQ = useQuery({
    queryKey: ['me'],
    enabled,
    queryFn: () => apiFetch<Me>('/auth/me', { token }),
  });
  // Operador não vê dashboard (RN-A02).
  useEffect(() => {
    if (meQ.data && meQ.data.role === 'operator') router.replace('/fila');
  }, [meQ.data, router]);

  const unitsQ = useQuery({
    queryKey: ['units'],
    enabled,
    queryFn: () => apiFetch<{ data: UnitOption[] }>('/units', { token }),
  });

  const query = useMemo(() => {
    const p = new URLSearchParams({ from, to });
    if (unitId) p.set('units', unitId);
    if (sectorId) p.set('sector', sectorId);
    return p.toString();
  }, [from, to, unitId, sectorId]);

  const overviewQ = useQuery({
    queryKey: ['overview', query],
    enabled,
    queryFn: () => apiFetch<Overview>(`/metrics/overview?${query}`, { token }),
  });

  const sectors = unitsQ.data?.data.find((u) => u.id === unitId)?.sectors ?? [];
  const ranking = useMemo(() => {
    const units = overviewQ.data?.units ?? [];
    return [...units].sort((a, b) => {
      if (a.conformity === null) return b.conformity === null ? 0 : 1;
      if (b.conformity === null) return -1;
      return a.conformity - b.conformity;
    });
  }, [overviewQ.data]);

  async function exportHistory() {
    setExporting(true);
    setExportError(null);
    try {
      const body: Record<string, unknown> = { from, to };
      if (unitId) body.units = [unitId];
      if (sectorId) body.sector = sectorId;
      const report = await apiFetch<ReportSummary>('/reports/history/pdf', {
        method: 'POST',
        token,
        body,
      });
      if (report.status === 'ready' && report.download) {
        await downloadFile(report.download, token, report.filename ?? 'historico.pdf');
      } else {
        router.push(`/relatorios/${report.id}`); // assíncrono (>50): acompanha o status
      }
    } catch (e) {
      setExportError(
        e instanceof ApiError ? (e.problem.title ?? tr('exportError')) : tr('exportError'),
      );
    } finally {
      setExporting(false);
    }
  }

  if (!ready) return <p className="p-8 text-aco">{t('loading')}</p>;
  if (!token) return null;

  const totals = overviewQ.data?.totals;

  const drillHref = (id: string) => {
    const p = new URLSearchParams({ from, to });
    if (sectorId) p.set('sector', sectorId);
    return `/painel/${id}?${p.toString()}`;
  };

  return (
    <main className="mx-auto max-w-5xl px-6 py-10">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <Link href="/equipe" className="text-xs text-aco hover:underline">
            {t('back')}
          </Link>
          <h1 className="mt-1 font-display text-3xl font-black uppercase tracking-tight text-tinta">
            {t('title')}
          </h1>
          <p className="mt-1 max-w-prose text-sm text-aco">{t('subtitle')}</p>
        </div>
        <div className="flex items-center gap-2">
          <NotificationBell token={token} />
          <button
            onClick={logout}
            className="rounded-folha border border-aco/30 px-3 py-1.5 text-sm text-tinta hover:bg-loza"
          >
            {tTeam('logout')}
          </button>
        </div>
      </header>

      {/* Checklist de onboarding (S01.2): visível até concluir/dispensar. */}
      <div className="mt-6">
        <OnboardingCard token={token} />
      </div>

      {/* Filtros: período / unidade / setor (S06.1). */}
      <Folha className="mt-6 p-4">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <TextField
            label={t('from')}
            type="date"
            value={from}
            onChange={(e) => setFrom(e.target.value)}
          />
          <TextField
            label={t('to')}
            type="date"
            value={to}
            onChange={(e) => setTo(e.target.value)}
          />
          <SelectField
            label={t('unit')}
            value={unitId}
            onChange={(e) => {
              setUnitId(e.target.value);
              setSectorId('');
            }}
          >
            <option value="">{t('allUnits')}</option>
            {unitsQ.data?.data.map((u) => (
              <option key={u.id} value={u.id}>
                {u.name}
              </option>
            ))}
          </SelectField>
          <SelectField
            label={t('sector')}
            value={sectorId}
            onChange={(e) => setSectorId(e.target.value)}
            disabled={!unitId || sectors.length === 0}
          >
            <option value="">{t('allSectors')}</option>
            {sectors.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </SelectField>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <button
            onClick={exportHistory}
            disabled={exporting}
            className="rounded-folha bg-tinta px-4 py-2 text-sm font-medium text-loza hover:opacity-90 disabled:opacity-60"
          >
            {exporting ? t('exporting') : t('exportHistory')}
          </button>
          {exportError ? <span className="text-sm text-reprova">{exportError}</span> : null}
        </div>
      </Folha>

      {overviewQ.isLoading ? (
        <p className="mt-6 text-aco">{t('loading')}</p>
      ) : overviewQ.isError ? (
        <p className="mt-6 text-reprova">{t('loadError')}</p>
      ) : (
        <>
          {/* KPIs consolidados. */}
          <section className="mt-6 grid grid-cols-2 gap-3 lg:grid-cols-5">
            <Kpi
              label={t('kpiConformity')}
              value={pct(totals?.conformity ?? null)}
              tone={confTone(totals?.conformity ?? null)}
            />
            <Kpi
              label={t('kpiPunctuality')}
              value={pct(totals?.punctuality ?? null)}
              tone={confTone(totals?.punctuality ?? null)}
            />
            <Kpi
              label={t('kpiOpenIssues')}
              value={String(totals?.openIssues ?? 0)}
              tone={totals?.openIssues ? 'janela' : 'neutro'}
            />
            <Kpi
              label={t('kpiOverdueIssues')}
              value={String(totals?.overdueIssues ?? 0)}
              tone={totals?.overdueIssues ? 'reprova' : 'neutro'}
            />
            <Kpi
              label={t('kpiMissed')}
              value={String(totals?.missed ?? 0)}
              tone={totals?.missed ? 'reprova' : 'neutro'}
            />
          </section>

          {/* Ranking de unidades — pior primeiro. */}
          <section className="mt-8">
            <h2 className="font-display text-lg font-bold uppercase tracking-wide text-tinta">
              {t('rankingTitle')}
            </h2>
            <p className="mt-1 text-sm text-aco">{t('rankingHint')}</p>
            <Folha className="mt-3 overflow-x-auto">
              {ranking.length === 0 ? (
                <p className="p-6 text-center text-aco">{t('empty')}</p>
              ) : (
                <table className="w-full min-w-[640px] text-left text-sm">
                  <thead className="border-b border-aco/20 font-mono text-xs uppercase tracking-wide text-aco">
                    <tr>
                      <th className="px-4 py-3">{t('colUnit')}</th>
                      <th className="px-4 py-3">{t('colConformity')}</th>
                      <th className="px-4 py-3">{t('colPunctuality')}</th>
                      <th className="px-4 py-3">{t('colIssues')}</th>
                      <th className="px-4 py-3">{t('colVolume')}</th>
                      <th className="px-4 py-3" />
                    </tr>
                  </thead>
                  <tbody>
                    {ranking.map((u) => (
                      <tr key={u.unitId} className="border-b border-aco/10 last:border-0">
                        <td className="px-4 py-3 font-medium text-tinta">{u.unitName}</td>
                        <td className="px-4 py-3">
                          <PillStatus tone={confTone(u.conformity)}>{pct(u.conformity)}</PillStatus>
                        </td>
                        <td className="px-4 py-3 text-tinta">{pct(u.punctuality)}</td>
                        <td className="px-4 py-3 text-tinta">
                          {u.openIssues}
                          {u.overdueIssues > 0 ? (
                            <span className="text-reprova"> / {u.overdueIssues}</span>
                          ) : (
                            <span className="text-aco"> / 0</span>
                          )}
                        </td>
                        <td className="px-4 py-3 font-mono text-xs text-aco">
                          {u.total} · {u.missed} {t('missedLabel')}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <Link
                            href={drillHref(u.unitId)}
                            className="text-sm text-conforme hover:underline"
                          >
                            {t('openDrill')}
                          </Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </Folha>
          </section>
        </>
      )}
    </main>
  );
}

function Kpi({ label, value, tone }: { label: string; value: string; tone: PillTone }) {
  const color =
    tone === 'conforme'
      ? 'text-conforme'
      : tone === 'reprova'
        ? 'text-reprova'
        : tone === 'janela'
          ? 'text-janela'
          : 'text-tinta';
  return (
    <Folha className="p-4">
      <p className="font-mono text-[11px] uppercase tracking-wide text-aco">{label}</p>
      <p className={`mt-1 font-display text-3xl font-black tabular-nums ${color}`}>{value}</p>
    </Folha>
  );
}
