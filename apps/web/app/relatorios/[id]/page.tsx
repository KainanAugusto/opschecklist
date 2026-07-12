'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useQuery } from '@tanstack/react-query';
import { Folha, PillStatus } from '@opsck/ui';
import { apiFetch, downloadFile } from '@/lib/api';
import { useRequireAuth } from '@/lib/use-require-auth';

interface ReportDetail {
  id: string;
  kind: 'execution' | 'history';
  status: 'pending' | 'ready' | 'failed';
  filename: string | null;
  contentHash: string | null;
  count: number;
  download: string | null;
}

export default function RelatorioPage() {
  const t = useTranslations('reports');
  const params = useParams<{ id: string }>();
  const { token, ready } = useRequireAuth();
  const enabled = ready && !!token;

  const q = useQuery({
    queryKey: ['report', params.id],
    enabled,
    queryFn: () => apiFetch<ReportDetail>(`/reports/${params.id}`, { token }),
    // Enquanto o assíncrono não fica pronto, refaz o polling a cada 3s.
    refetchInterval: (query) => (query.state.data?.status === 'pending' ? 3000 : false),
  });

  if (!ready) return <p className="p-8 text-aco">{t('loading')}</p>;
  if (!token) return null;

  const r = q.data;

  return (
    <main className="mx-auto max-w-2xl px-6 py-10">
      <Link href="/painel" className="text-xs text-aco hover:underline">
        {t('back')}
      </Link>
      <h1 className="mt-2 font-display text-3xl font-black uppercase tracking-tight text-tinta">
        {t('title')}
      </h1>

      {q.isLoading ? (
        <p className="mt-6 text-aco">{t('loading')}</p>
      ) : q.isError || !r ? (
        <p className="mt-6 text-reprova">{t('notFound')}</p>
      ) : (
        <Folha className="mt-6 space-y-4 p-6">
          <div className="flex items-center justify-between">
            <p className="text-sm text-aco">{t('count', { count: r.count })}</p>
            <PillStatus
              tone={
                r.status === 'ready' ? 'conforme' : r.status === 'failed' ? 'reprova' : 'janela'
              }
            >
              {r.status === 'ready'
                ? t('statusReady')
                : r.status === 'failed'
                  ? t('statusFailed')
                  : t('statusPending')}
            </PillStatus>
          </div>

          {r.status === 'pending' ? (
            <p className="text-sm text-aco">{t('generatedAsync')}</p>
          ) : null}

          {r.status === 'ready' && r.download ? (
            <>
              <button
                onClick={() => downloadFile(r.download!, token, r.filename ?? 'relatorio.pdf')}
                className="rounded-folha bg-conforme px-5 py-3 font-medium text-loza shadow-folha transition-opacity hover:opacity-90"
              >
                {t('download')}
              </button>
              {r.contentHash ? (
                <div className="rounded-folha border border-dashed border-aco/40 p-3">
                  <p className="text-xs text-aco">{t('hash')}</p>
                  <code className="mt-1 block break-all font-mono text-[11px] text-tinta">
                    {r.contentHash}
                  </code>
                </div>
              ) : null}
            </>
          ) : null}
        </Folha>
      )}
    </main>
  );
}
