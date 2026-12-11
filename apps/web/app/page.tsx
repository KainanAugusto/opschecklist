import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import { Carimbo, Folha, PillStatus } from '@opsck/ui';

export default async function Home() {
  const t = await getTranslations('landing');

  return (
    <main className="mx-auto grid max-w-6xl gap-10 px-6 py-16 lg:grid-cols-2 lg:items-center lg:py-24">
      <section>
        <p className="mb-3 font-mono text-xs uppercase tracking-[0.2em] text-aco">
          {t('eyebrow')}
        </p>
        <h1 className="font-display text-4xl font-black uppercase leading-[1.05] tracking-tight text-tinta sm:text-5xl">
          {t('title')}
        </h1>
        <p className="mt-5 max-w-prose text-lg text-tinta/80">{t('subtitle')}</p>
        <div className="mt-8 flex flex-wrap gap-3">
          <a
            href="/gerador"
            className="rounded-folha bg-conforme px-5 py-3 font-medium text-loza shadow-folha transition-opacity hover:opacity-90"
          >
            {t('cta')}
          </a>
          <a
            href="/checklists"
            className="rounded-folha border border-aco/30 px-5 py-3 font-medium text-tinta transition-colors hover:bg-loza"
          >
            {t('secondary')}
          </a>
        </div>
        <Link href="/demo" className="mt-5 inline-flex min-h-12 items-center font-medium text-conforme underline underline-offset-4">{t('demo')}</Link>
      </section>

      {/* A "folha viva": um cartão de turno com o carimbo — a prova (doc 07 §3/§4). */}
      <section className="relative">
        <Folha className="p-5">
          <div className="flex items-center justify-between border-b border-dashed border-aco/40 pb-3">
            <span className="font-display text-sm font-bold uppercase tracking-wider text-tinta">
              {t('sampleUnitLabel')}
            </span>
            <PillStatus tone="conforme">✓ {t('sampleStatusOk')}</PillStatus>
          </div>

          <ul className="mt-4 space-y-3 text-sm">
            <li className="flex items-center justify-between">
              <span>{t('sampleItemKitchen')}</span>
              <PillStatus tone="conforme">✓ {t('sampleStatusOk')}</PillStatus>
            </li>
            <li className="flex items-center justify-between">
              <span>{t('sampleItemColdRooms')}</span>
              <PillStatus tone="janela">◷ {t('sampleStatusLate')}</PillStatus>
            </li>
            <li className="flex items-center justify-between">
              <span>{t('sampleItemPpe')}</span>
              <PillStatus tone="reprova">✕ {t('sampleStatusMissed')}</PillStatus>
            </li>
          </ul>

          <div className="mt-6 flex justify-end">
            <Carimbo
              title={t('stampTitle')}
              time="06:47"
              who={t('stampWho')}
              summary={t('stampSummary')}
              tone="conforme"
            />
          </div>
        </Folha>
      </section>
    </main>
  );
}
