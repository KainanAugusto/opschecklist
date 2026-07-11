'use client';

import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useQuery } from '@tanstack/react-query';
import { Folha, PillStatus } from '@opsck/ui';
import { apiFetch } from '@/lib/api';
import { useRequireAuth } from '@/lib/use-require-auth';

interface TemplateRow {
  id: string;
  name: string | null;
  version: number | null;
  itemCount: number;
  publicationCount: number;
  archivedAt: string | null;
  createdAt: string;
}

export default function ModelosPage() {
  const t = useTranslations('templates');
  const { token, ready } = useRequireAuth();
  const q = useQuery({
    queryKey: ['templates'],
    enabled: ready && !!token,
    queryFn: () => apiFetch<{ data: TemplateRow[] }>('/templates', { token }),
  });

  if (!ready) return <p className="p-8 text-aco">{t('loading')}</p>;
  if (!token) return null;

  return (
    <main className="mx-auto max-w-4xl px-6 py-10">
      <header className="flex items-center justify-between">
        <div>
          <Link href="/equipe" className="text-xs text-aco hover:underline">
            ← Equipe
          </Link>
          <h1 className="mt-1 font-display text-3xl font-black uppercase tracking-tight text-tinta">
            {t('title')}
          </h1>
          <p className="mt-1 text-sm text-aco">{t('subtitle')}</p>
        </div>
        <div className="flex items-center gap-2">
          <Link
            href="/biblioteca"
            className="rounded-folha border border-aco/30 px-3 py-2 text-sm text-tinta hover:bg-loza"
          >
            {t('library')}
          </Link>
          <Link
            href="/agendamentos"
            className="rounded-folha border border-aco/30 px-3 py-2 text-sm text-tinta hover:bg-loza"
          >
            Agendamentos
          </Link>
          <Link
            href="/modelos/novo"
            className="rounded-folha bg-conforme px-4 py-2 font-medium text-loza hover:opacity-90"
          >
            {t('new')}
          </Link>
        </div>
      </header>

      <div className="mt-6 space-y-3">
        {q.isLoading ? (
          <p className="text-aco">{t('loading')}</p>
        ) : q.isError ? (
          <p className="text-reprova">{t('loadError')}</p>
        ) : q.data && q.data.data.length === 0 ? (
          <Folha className="p-6 text-center text-aco">{t('empty')}</Folha>
        ) : (
          q.data?.data.map((row) => (
            <Link key={row.id} href={`/modelos/${row.id}`} className="block">
              <Folha className="flex items-center justify-between p-4 transition-colors hover:border-conforme/40">
                <div>
                  <p className="font-medium text-tinta">{row.name ?? '—'}</p>
                  <p className="font-mono text-xs text-aco">
                    v{row.version} · {row.itemCount} {t('items')}
                  </p>
                </div>
                <span className="flex items-center gap-2">
                  {row.publicationCount > 0 ? (
                    <PillStatus tone="conforme">{t('published')}</PillStatus>
                  ) : null}
                  {row.archivedAt ? <PillStatus tone="neutro">{t('archived')}</PillStatus> : null}
                  <span className="text-sm text-conforme">{t('edit')} →</span>
                </span>
              </Folha>
            </Link>
          ))
        )}
      </div>
    </main>
  );
}
