import type { Metadata } from 'next';
import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import { Folha } from '@opsck/ui';
import { publicGet } from '@/lib/public-api';

interface TemplateRow {
  slug: string;
  segment: string;
  title: string;
  description: string;
  itemCount: number;
}

export const metadata: Metadata = {
  title: 'Modelos de checklist operacional | OpsChecklist',
  description:
    'Modelos prontos de checklist por segmento (restaurante, hotel, clínica e mais). Use grátis, baixe em PDF ou importe para sua conta.',
  alternates: { canonical: '/checklists' },
};

/** Página SEO índice (S09.2, RN-K03): HTML completo, indexável, por segmento. */
export default async function ChecklistsIndex() {
  const t = await getTranslations('seo');
  let templates: TemplateRow[] = [];
  try {
    templates = (await publicGet<{ data: TemplateRow[] }>('/public/templates')).data;
  } catch {
    templates = [];
  }

  const bySegment = new Map<string, TemplateRow[]>();
  for (const tpl of templates) {
    const list = bySegment.get(tpl.segment) ?? [];
    list.push(tpl);
    bySegment.set(tpl.segment, list);
  }

  return (
    <main className="mx-auto max-w-4xl px-6 py-12">
      <header>
        <h1 className="font-display text-4xl font-black uppercase leading-tight tracking-tight text-tinta">
          {t('indexTitle')}
        </h1>
        <p className="mt-3 max-w-prose text-lg text-tinta/80">{t('indexSubtitle')}</p>
        <div className="mt-6 flex flex-wrap gap-3">
          <Link
            href="/gerador"
            className="rounded-folha bg-conforme px-5 py-3 font-medium text-loza shadow-folha hover:opacity-90"
          >
            {t('generateCta')}
          </Link>
        </div>
      </header>

      {[...bySegment.entries()].map(([segment, rows]) => (
        <section key={segment} className="mt-10">
          <h2 className="font-display text-lg font-bold uppercase tracking-wide text-aco">
            {segment}
          </h2>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            {rows.map((tpl) => (
              <Link key={tpl.slug} href={`/checklists/${tpl.slug}`} className="block">
                <Folha className="h-full p-4 transition-colors hover:bg-loza">
                  <h3 className="font-medium text-tinta">{tpl.title}</h3>
                  <p className="mt-1 line-clamp-2 text-sm text-aco">{tpl.description}</p>
                  <p className="mt-2 font-mono text-xs text-aco">
                    {t('items', { count: tpl.itemCount })}
                  </p>
                </Folha>
              </Link>
            ))}
          </div>
        </section>
      ))}
    </main>
  );
}
