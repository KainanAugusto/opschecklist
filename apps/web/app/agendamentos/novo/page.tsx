'use client';

import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { ScheduleForm } from '@/components/schedule-form';
import { useRequireAuth } from '@/lib/use-require-auth';

export default function NovoAgendamentoPage() {
  const t = useTranslations('scheduleEditor');
  const { token, ready } = useRequireAuth();

  if (!ready || !token) return null;

  return (
    <main className="mx-auto max-w-5xl px-6 py-10">
      <Link href="/agendamentos" className="text-sm text-aco hover:underline">
        ← {t('back')}
      </Link>
      <h1 className="mt-3 font-display text-3xl font-black uppercase tracking-tight text-tinta">
        {t('title')}
      </h1>
      <div className="mt-6">
        <ScheduleForm token={token} />
      </div>
    </main>
  );
}
