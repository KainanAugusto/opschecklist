'use client';

import { appLocale } from '@/lib/locale';
import { useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ItemType } from '@opsck/shared';
import { Folha, PillStatus, type PillTone } from '@opsck/ui';
import { ApiError, apiFetch, downloadFile, fileUrl } from '@/lib/api';
import { useRequireAuth } from '@/lib/use-require-auth';

interface Answer {
  value: unknown;
  result: 'pass' | 'fail' | 'na';
  note: string | null;
  deviceTime: string;
  serverTime: string;
  origin: 'online' | 'offline';
  author: string;
}
interface DetailItem {
  id: string;
  type: ItemType;
  label: string;
  critical: boolean;
  config: Record<string, unknown>;
  answer: Answer | null;
}
interface Rectification {
  id: string;
  note: string;
  author: string;
  createdAt: string;
}
interface Duplicate {
  id: string;
  completedBy: string | null;
  completedAt: string | null;
}
interface Detail {
  id: string;
  status: string;
  occurrenceLabel: string | null;
  isAdhoc: boolean;
  template: string;
  completedAt: string | null;
  completedBy: { id: string; name: string } | null;
  lateSync: boolean;
  signatureKey: string | null;
  items: DetailItem[];
  rectifications: Rectification[];
  duplicates: Duplicate[];
}
interface Me {
  role: 'admin' | 'manager' | 'operator';
}

const resultTone: Record<string, PillTone> = { pass: 'conforme', fail: 'reprova', na: 'neutro' };

const dt = (iso: string) =>
  new Intl.DateTimeFormat(appLocale(), {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).format(new Date(iso));

interface ReportSummary {
  id: string;
  status: 'pending' | 'ready' | 'failed';
  filename: string | null;
  download: string | null;
}

export default function RegistroDetailPage() {
  const t = useTranslations('records');
  const tr = useTranslations('reports');
  const params = useParams<{ id: string }>();
  const id = params.id;
  const { token, ready } = useRequireAuth();
  const qc = useQueryClient();
  const enabled = ready && !!token;

  const meQ = useQuery({
    queryKey: ['me'],
    enabled,
    queryFn: () => apiFetch<Me>('/auth/me', { token }),
  });
  const q = useQuery({
    queryKey: ['record', id],
    enabled,
    queryFn: () => apiFetch<Detail>(`/executions/${id}`, { token }),
  });

  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);

  const exportPdf = useMutation({
    mutationFn: () =>
      apiFetch<ReportSummary>(`/reports/execution/${id}/pdf`, { method: 'POST', token }),
    onSuccess: async (r) => {
      setExportError(null);
      if (r.download) await downloadFile(r.download, token, r.filename ?? 'registro.pdf');
    },
    onError: (e) =>
      setExportError(
        e instanceof ApiError ? (e.problem.title ?? tr('exportError')) : tr('exportError'),
      ),
  });

  const rectify = useMutation({
    mutationFn: () =>
      apiFetch(`/executions/${id}/rectifications`, { method: 'POST', token, body: { note } }),
    onSuccess: () => {
      setNote('');
      setError(null);
      void qc.invalidateQueries({ queryKey: ['record', id] });
    },
    onError: (e) =>
      setError(e instanceof ApiError ? (e.problem.title ?? t('rectifyError')) : t('rectifyError')),
  });

  function renderValue(item: DetailItem): string {
    const a = item.answer;
    if (!a) return '—';
    switch (item.type) {
      case 'yes_no':
        return a.value === true ? t('yes') : a.value === false ? t('no') : '—';
      case 'choice': {
        const opts = Array.isArray(item.config.options)
          ? (item.config.options as Array<{ id: string; label: string }>)
          : [];
        const ids = Array.isArray(a.value) ? (a.value as string[]) : [];
        return ids.map((v) => opts.find((o) => o.id === v)?.label ?? v).join(', ') || '—';
      }
      case 'number':
        return `${String(a.value)}${typeof item.config.unit === 'string' ? ` ${item.config.unit}` : ''}`;
      case 'text':
        return typeof a.value === 'string' ? a.value : '—';
      case 'photo':
        return t('photoNone');
    }
  }

  if (!ready) return <p className="p-8 text-aco">{t('loading')}</p>;
  if (!token) return null;

  const d = q.data;
  const canRectify = meQ.data?.role === 'admin' || meQ.data?.role === 'manager';

  return (
    <main className="mx-auto max-w-3xl px-6 py-10">
      <Link href="/registros" className="text-xs text-aco hover:underline">
        {t('backList')}
      </Link>

      {q.isLoading ? (
        <p className="mt-6 text-aco">{t('loading')}</p>
      ) : q.isError || !d ? (
        <p className="mt-6 text-reprova">{t('loadError')}</p>
      ) : (
        <>
          <header className="mt-2 flex items-start justify-between gap-4">
            <div>
              {d.occurrenceLabel ? (
                <p className="font-display text-xs font-bold uppercase tracking-wider text-aco">
                  {d.occurrenceLabel}
                  {d.isAdhoc ? ` · ${t('adhoc')}` : ''}
                </p>
              ) : null}
              <h1 className="mt-0.5 font-display text-3xl font-black uppercase tracking-tight text-tinta">
                {d.template}
              </h1>
              {d.completedBy && d.completedAt ? (
                <p className="mt-1 text-sm text-aco">
                  {t('signedBy', { name: d.completedBy.name, time: dt(d.completedAt) })}
                </p>
              ) : null}
              {d.signatureKey ? (
                <img
                  src={fileUrl(d.signatureKey)}
                  alt={t('signatureAlt')}
                  className="mt-2 h-20 rounded-folha border border-aco/20 bg-loza p-1"
                />
              ) : null}
            </div>
            <div className="flex flex-col items-end gap-2">
              {d.lateSync ? <PillStatus tone="janela">{t('lateSync')}</PillStatus> : null}
              {canRectify ? (
                <button
                  onClick={() => exportPdf.mutate()}
                  disabled={exportPdf.isPending}
                  className="rounded-folha border border-aco/30 px-3 py-1.5 text-sm text-tinta hover:bg-loza disabled:opacity-60"
                >
                  {exportPdf.isPending ? tr('exporting') : tr('exportPdf')}
                </button>
              ) : null}
              {exportError ? <span className="text-xs text-reprova">{exportError}</span> : null}
            </div>
          </header>

          <ul className="mt-6 space-y-2">
            {d.items.map((it, i) => (
              <Folha key={it.id} className="p-4">
                <div className="flex items-start justify-between gap-3">
                  <span className="font-medium text-tinta">
                    {i + 1}. {it.label}
                    {it.critical ? (
                      <span className="ml-2 text-xs uppercase text-reprova">{t('critical')}</span>
                    ) : null}
                  </span>
                  {it.answer ? (
                    <PillStatus tone={resultTone[it.answer.result] ?? 'neutro'}>
                      {t(`result_${it.answer.result}`)}
                    </PillStatus>
                  ) : (
                    <PillStatus tone="neutro">{t('noAnswer')}</PillStatus>
                  )}
                </div>
                <p className="mt-2 text-lg text-tinta">{renderValue(it)}</p>
                {it.answer?.note ? (
                  <p className="mt-1 text-sm italic text-aco">“{it.answer.note}”</p>
                ) : null}
                {it.answer ? (
                  <p className="mt-2 font-mono text-[11px] text-aco">
                    {it.answer.author} · {t('origin_' + it.answer.origin)} · {t('deviceAt')}{' '}
                    {dt(it.answer.deviceTime)} · {t('serverAt')} {dt(it.answer.serverTime)}
                  </p>
                ) : null}
              </Folha>
            ))}
          </ul>

          {/* Conclusões duplicadas (RN-E08): outro operador concluiu a mesma execução
              offline; a principal venceu e a duplicata fica preservada aqui. */}
          {d.duplicates.length > 0 ? (
            <section className="mt-8">
              <h2 className="font-display text-lg font-bold uppercase tracking-wide text-tinta">
                {t('duplicatesTitle')}
              </h2>
              <p className="mt-1 text-sm text-aco">{t('duplicatesHint')}</p>
              <ul className="mt-3 space-y-2">
                {d.duplicates.map((dup) => (
                  <Folha key={dup.id} className="border-l-2 border-janela p-3">
                    <p className="text-sm text-tinta">
                      {dup.completedBy
                        ? t('duplicateBy', {
                            name: dup.completedBy,
                            time: dup.completedAt ? dt(dup.completedAt) : '—',
                          })
                        : dup.id}
                    </p>
                  </Folha>
                ))}
              </ul>
            </section>
          ) : null}

          {/* Retificações (RN-E05): a resposta original nunca muda; correções vêm aqui. */}
          <section className="mt-8">
            <h2 className="font-display text-lg font-bold uppercase tracking-wide text-tinta">
              {t('rectifications')}
            </h2>
            {d.rectifications.length > 0 ? (
              <ul className="mt-3 space-y-2">
                {d.rectifications.map((r) => (
                  <Folha key={r.id} className="border-l-2 border-janela p-3">
                    <p className="text-sm text-tinta">{r.note}</p>
                    <p className="mt-1 font-mono text-[11px] text-aco">
                      {r.author} · {dt(r.createdAt)}
                    </p>
                  </Folha>
                ))}
              </ul>
            ) : (
              <p className="mt-2 text-sm text-aco">{t('noRectifications')}</p>
            )}

            {canRectify ? (
              <form
                onSubmit={(e: FormEvent) => {
                  e.preventDefault();
                  if (note.trim()) rectify.mutate();
                }}
                className="mt-4"
              >
                <textarea
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder={t('rectifyPlaceholder')}
                  rows={3}
                  className="w-full rounded-folha border border-aco/30 bg-loza p-3 text-sm text-tinta"
                />
                {error ? <p className="mt-1 text-sm text-reprova">{error}</p> : null}
                <button
                  type="submit"
                  disabled={!note.trim() || rectify.isPending}
                  className="mt-2 rounded-folha bg-tinta px-4 py-2 font-medium text-loza hover:opacity-90 disabled:opacity-40"
                >
                  {rectify.isPending ? t('rectifySaving') : t('rectifyAdd')}
                </button>
              </form>
            ) : null}
          </section>
        </>
      )}
    </main>
  );
}
