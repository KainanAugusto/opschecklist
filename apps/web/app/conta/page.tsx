'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Folha } from '@opsck/ui';
import { ApiError, apiFetch } from '@/lib/api';
import { useSession } from '@/lib/session';
import { TextField } from '@/components/form';

interface Me {
  role: 'admin' | 'manager' | 'operator';
}
interface Org {
  id: string;
  name: string;
  slug: string;
}
interface ReportSummary {
  id: string;
  status: string;
}

export default function ContaPage() {
  const t = useTranslations('account');
  const router = useRouter();
  const { token, ready, logout } = useSession();
  const enabled = ready && !!token;

  const [confirmation, setConfirmation] = useState('');
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const meQ = useQuery({
    queryKey: ['me'],
    enabled,
    queryFn: () => apiFetch<Me>('/auth/me', { token }),
  });
  const orgQ = useQuery({
    queryKey: ['org'],
    enabled: enabled && meQ.data?.role === 'admin',
    queryFn: () => apiFetch<Org>('/org', { token }),
  });

  const exportData = useMutation({
    mutationFn: () => apiFetch<ReportSummary>('/account/export', { method: 'POST', token }),
    onSuccess: () => {
      setError(null);
      setNotice(t('exportRequested'));
    },
    onError: (e) =>
      setError(e instanceof ApiError ? (e.problem.title ?? t('actionError')) : t('actionError')),
  });

  const deleteAccount = useMutation({
    mutationFn: () => apiFetch('/account', { method: 'DELETE', token, body: { confirmation } }),
    onSuccess: () => {
      setError(null);
      setNotice(t('deleted'));
      setTimeout(() => {
        logout();
        router.push('/entrar');
      }, 1500);
    },
    onError: (e) =>
      setError(e instanceof ApiError ? (e.problem.title ?? t('actionError')) : t('actionError')),
  });

  if (!ready) return <p className="p-8 text-aco">{t('loading')}</p>;
  if (!token) return null;
  if (meQ.data && meQ.data.role !== 'admin') {
    return (
      <main className="mx-auto max-w-2xl px-6 py-10">
        <Link href="/equipe" className="text-xs text-aco hover:underline">
          {t('back')}
        </Link>
        <p className="mt-6 text-aco">{t('onlyAdmin')}</p>
      </main>
    );
  }

  const slug = orgQ.data?.slug ?? '';

  return (
    <main className="mx-auto max-w-2xl px-6 py-10">
      <Link href="/equipe" className="text-xs text-aco hover:underline">
        {t('back')}
      </Link>
      <h1 className="mt-1 font-display text-3xl font-black uppercase tracking-tight text-tinta">
        {t('title')}
      </h1>
      <p className="mt-1 text-sm text-aco">{t('subtitle')}</p>

      {notice ? <p className="mt-4 text-sm text-conforme">{notice}</p> : null}
      {error ? <p className="mt-4 text-sm text-reprova">{error}</p> : null}

      {/* Export (RN-J02). */}
      <Folha className="mt-6 p-5">
        <h2 className="font-display text-lg font-bold uppercase tracking-wide text-tinta">
          {t('exportTitle')}
        </h2>
        <p className="mt-1 text-sm text-aco">{t('exportHint')}</p>
        <button
          onClick={() => exportData.mutate()}
          disabled={exportData.isPending}
          className="mt-4 rounded-folha bg-tinta px-5 py-2.5 font-medium text-loza hover:opacity-90 disabled:opacity-60"
        >
          {exportData.isPending ? t('exporting') : t('exportBtn')}
        </button>
      </Folha>

      {/* Exclusão (RN-J02). */}
      <Folha className="mt-6 border-l-4 border-reprova p-5">
        <p className="font-mono text-[11px] uppercase tracking-wide text-reprova">
          {t('dangerTitle')}
        </p>
        <h2 className="mt-1 font-display text-lg font-bold uppercase tracking-wide text-tinta">
          {t('deleteTitle')}
        </h2>
        <p className="mt-1 text-sm text-aco">{t('deleteHint')}</p>
        <code className="mt-2 block break-all rounded-folha bg-azulejo px-2 py-1 font-mono text-sm text-tinta">
          {slug}
        </code>
        <div className="mt-3">
          <TextField
            label={t('deleteConfirmLabel')}
            value={confirmation}
            onChange={(e) => setConfirmation(e.target.value)}
          />
        </div>
        <button
          onClick={() => deleteAccount.mutate()}
          disabled={deleteAccount.isPending || confirmation.trim() !== slug || !slug}
          className="mt-3 rounded-folha bg-reprova px-5 py-2.5 font-medium text-loza hover:opacity-90 disabled:opacity-40"
        >
          {deleteAccount.isPending ? t('deleting') : t('deleteBtn')}
        </button>
      </Folha>
    </main>
  );
}
