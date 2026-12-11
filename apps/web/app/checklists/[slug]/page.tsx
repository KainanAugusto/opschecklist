import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { Folha, PillStatus } from '@opsck/ui';
import { publicGet } from '@/lib/public-api';

interface Detail {
  slug: string;
  segment: string;
  title: string;
  description: string;
  items: { label: string; type: string; critical: boolean }[];
}

async function load(slug: string): Promise<Detail | null> {
  try {
    return await publicGet<Detail>(`/public/templates/${encodeURIComponent(slug)}`);
  } catch {
    return null;
  }
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const t = await load(slug);
  if (!t) return { title: (await getTranslations('seo'))('notFoundTitle') };
  return {
    title: `${t.title} | OpsChecklist`,
    description: t.description,
    alternates: { canonical: `/checklists/${t.slug}` },
    openGraph: { title: t.title, description: t.description, type: 'article' },
  };
}

const typeLabelKey: Record<string, string> = {
  yes_no: 'typeYesNo',
  number: 'typeNumber',
  choice: 'typeChoice',
  text: 'typeText',
  photo: 'typePhoto',
};

/** Página SEO de um modelo (S09.2, RN-K03): HTML completo + schema.org. */
export default async function ChecklistDetail({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const t = await load(slug);
  if (!t) notFound();
  const tr = await getTranslations('seo');

  // schema.org ItemList — o checklist como lista ordenada de itens.
  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    name: t.title,
    description: t.description,
    numberOfItems: t.items.length,
    itemListElement: t.items.map((it, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      name: it.label,
    })),
  };

  return (
    <main className="mx-auto max-w-3xl px-6 py-12">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />

      <Link href="/checklists" className="text-xs text-aco hover:underline">
        {tr('backToLibrary')}
      </Link>

      <header className="mt-2">
        <p className="font-mono text-xs uppercase tracking-[0.2em] text-aco">
          {tr('segmentLabel')}: {t.segment}
        </p>
        <h1 className="mt-2 font-display text-4xl font-black uppercase leading-tight tracking-tight text-tinta">
          {t.title}
        </h1>
        <p className="mt-3 max-w-prose text-lg text-tinta/80">{t.description}</p>
        <div className="mt-6 flex flex-wrap gap-3">
          <Link
            href="/gerador"
            className="rounded-folha bg-conforme px-5 py-3 font-medium text-loza shadow-folha hover:opacity-90"
          >
            {tr('downloadPdf')}
          </Link>
          <Link
            href="/criar-conta"
            className="rounded-folha border border-aco/30 px-5 py-3 font-medium text-tinta hover:bg-loza"
          >
            {tr('createFree')}
          </Link>
        </div>
      </header>

      <section className="mt-10">
        <h2 className="font-display text-lg font-bold uppercase tracking-wide text-tinta">
          {tr('whatIncludes')} · {tr('items', { count: t.items.length })}
        </h2>
        <ol className="mt-4 space-y-2">
          {t.items.map((it, i) => (
            <Folha key={i} className="flex items-start justify-between gap-3 p-4">
              <span className="text-tinta">
                <span className="mr-2 font-mono text-sm text-aco">{i + 1}.</span>
                {it.label}
                {it.critical ? (
                  <span className="ml-2 align-middle">
                    <PillStatus tone="reprova">{tr('critical')}</PillStatus>
                  </span>
                ) : null}
              </span>
              <span className="whitespace-nowrap font-mono text-xs text-aco">
                {typeLabelKey[it.type] ? tr(typeLabelKey[it.type]!) : it.type}
              </span>
            </Folha>
          ))}
        </ol>
      </section>
    </main>
  );
}
