'use client';

import { useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Folha } from '@opsck/ui';
import { ApiError, apiFetch } from '@/lib/api';
import { useRequireAuth } from '@/lib/use-require-auth';
import { SelectField } from '@/components/form';

interface Unit {
  id: string;
  name: string;
}
interface Template {
  id: string;
  name: string | null;
  publicationUnitIds: string[];
}

export default function AvulsaPage() {
  const t = useTranslations('adhoc');
  const router = useRouter();
  const { token, ready } = useRequireAuth();
  const enabled = ready && !!token;

  const unitsQ = useQuery({
    queryKey: ['units'],
    enabled,
    queryFn: () => apiFetch<{ data: Unit[] }>('/units', { token }),
  });
  const templatesQ = useQuery({
    queryKey: ['templates'],
    enabled,
    queryFn: () => apiFetch<{ data: Template[] }>('/templates', { token }),
  });

  const [unitId, setUnitId] = useState('');
  const [templateId, setTemplateId] = useState('');
  const [error, setError] = useState<string | null>(null);

  // Só templates publicados na unidade escolhida podem virar avulsa (RN-D07).
  const templates = (templatesQ.data?.data ?? []).filter(
    (tpl) => tpl.name && (!unitId || tpl.publicationUnitIds.includes(unitId)),
  );

  const start = useMutation({
    mutationFn: () =>
      apiFetch<{ id: string }>('/executions', {
        method: 'POST',
        token,
        body: { templateId, unitId },
      }),
    onSuccess: (r) => router.push(`/fila/${r.id}`),
    onError: (e) =>
      setError(e instanceof ApiError ? (e.problem.title ?? t('error')) : t('error')),
  });

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    start.mutate();
  }

  if (!ready) return <p className="p-8 text-aco">{t('loading')}</p>;
  if (!token) return null;

  const canStart = !!unitId && !!templateId && !start.isPending;

  return (
    <main className="mx-auto max-w-md px-4 py-8">
      <Link href="/fila" className="text-xs text-aco hover:underline">
        {t('back')}
      </Link>
      <h1 className="mt-1 font-display text-3xl font-black uppercase tracking-tight text-tinta">
        {t('title')}
      </h1>
      <p className="mt-1 text-sm text-aco">{t('subtitle')}</p>

      <Folha className="mt-6 p-5">
        <form onSubmit={onSubmit} className="space-y-4">
          <SelectField
            label={t('unit')}
            value={unitId}
            onChange={(e) => {
              setUnitId(e.target.value);
              setTemplateId(''); // troca de unidade zera o template (pode não estar publicado)
            }}
          >
            <option value="">{t('unitPlaceholder')}</option>
            {unitsQ.data?.data.map((u) => (
              <option key={u.id} value={u.id}>
                {u.name}
              </option>
            ))}
          </SelectField>

          <SelectField
            label={t('template')}
            value={templateId}
            onChange={(e) => setTemplateId(e.target.value)}
            disabled={!unitId}
          >
            <option value="">{unitId ? t('templatePlaceholder') : t('pickUnitFirst')}</option>
            {templates.map((tpl) => (
              <option key={tpl.id} value={tpl.id}>
                {tpl.name}
              </option>
            ))}
          </SelectField>

          {unitId && templates.length === 0 ? (
            <p className="text-sm text-aco">{t('noneForUnit')}</p>
          ) : null}
          {error ? <p className="text-sm text-reprova">{error}</p> : null}

          <button
            type="submit"
            disabled={!canStart}
            className="min-h-[48px] w-full rounded-folha bg-conforme px-4 text-lg font-medium text-loza hover:opacity-90 disabled:opacity-40"
          >
            {start.isPending ? t('starting') : t('start')}
          </button>
        </form>
      </Folha>
    </main>
  );
}
