'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Folha } from '@opsck/ui';
import { ApiError, apiFetch } from '@/lib/api';
import { useRequireAuth } from '@/lib/use-require-auth';

interface LibraryTemplate {
  id: string;
  segment: string;
  title: string;
  description: string;
  itemCount: number;
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export default function BibliotecaPage() {
  const t = useTranslations('library');
  const router = useRouter();
  const { token, ready } = useRequireAuth();
  const enabled = ready && !!token;
  const [error, setError] = useState<string | null>(null);

  const q = useQuery({
    queryKey: ['public-library'],
    enabled,
    queryFn: () => apiFetch<{ data: LibraryTemplate[] }>('/public-library', { token }),
  });

  const importTpl = useMutation({
    mutationFn: (id: string) =>
      apiFetch<{ templateId: string }>(`/public-library/${id}/import`, { method: 'POST', token }),
    onSuccess: (r) => router.push(`/modelos/${r.templateId}`),
    onError: (e) => setError(e instanceof ApiError ? (e.problem.title ?? t('importError')) : t('importError')),
  });

  if (!ready) return <p className="p-8 text-aco">{t('loading')}</p>;
  if (!token) return null;

  const rows = q.data?.data ?? [];
  // Agrupa por segmento preservando a ordem (a API já vem ordenada por segmento).
  const bySegment = rows.reduce<Record<string, LibraryTemplate[]>>((acc, tpl) => {
    (acc[tpl.segment] ??= []).push(tpl);
    return acc;
  }, {});

  return (
    <main className="mx-auto max-w-3xl px-6 py-10">
      <header>
        <Link href="/modelos" className="text-xs text-aco hover:underline">
          {t('back')}
        </Link>
        <h1 className="mt-1 font-display text-3xl font-black uppercase tracking-tight text-tinta">
          {t('title')}
        </h1>
        <p className="mt-1 text-sm text-aco">{t('subtitle')}</p>
      </header>

      {error ? <p className="mt-4 text-sm text-reprova">{error}</p> : null}

      {q.isLoading ? (
        <p className="mt-6 text-aco">{t('loading')}</p>
      ) : q.isError ? (
        <p className="mt-6 text-reprova">{t('loadError')}</p>
      ) : rows.length === 0 ? (
        <Folha className="mt-6 p-6 text-center text-aco">{t('empty')}</Folha>
      ) : (
        Object.entries(bySegment).map(([segment, templates]) => (
          <section key={segment} className="mt-8">
            <h2 className="font-display text-sm font-bold uppercase tracking-wider text-aco">
              {cap(segment)}
            </h2>
            <div className="mt-3 space-y-3">
              {templates.map((tpl) => (
                <Folha key={tpl.id} className="flex items-start justify-between gap-4 p-4">
                  <div>
                    <p className="font-medium text-tinta">{tpl.title}</p>
                    <p className="mt-0.5 text-sm text-aco">{tpl.description}</p>
                    <p className="mt-1 font-mono text-xs text-aco">{t('items', { count: tpl.itemCount })}</p>
                  </div>
                  <button
                    onClick={() => {
                      setError(null);
                      importTpl.mutate(tpl.id);
                    }}
                    disabled={importTpl.isPending}
                    className="shrink-0 rounded-folha bg-conforme px-4 py-2 font-medium text-loza hover:opacity-90 disabled:opacity-60"
                  >
                    {importTpl.isPending && importTpl.variables === tpl.id ? t('importing') : t('import')}
                  </button>
                </Folha>
              ))}
            </div>
          </section>
        ))
      )}
    </main>
  );
}
