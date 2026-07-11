'use client';

import { useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { Folha } from '@opsck/ui';
import { ApiError, apiFetch } from '@/lib/api';
import { useSession } from '@/lib/session';
import { TextField } from '@/components/form';

export default function EntrarPage() {
  const t = useTranslations('login');
  const router = useRouter();
  const { setToken } = useSession();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<{ accessToken: string }>('/auth/login', {
        method: 'POST',
        body: { email, password },
      });
      setToken(res.accessToken);
      router.push('/equipe');
    } catch (err) {
      setError(err instanceof ApiError ? (err.problem.title ?? t('error')) : t('error'));
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="mx-auto flex min-h-dvh max-w-md items-center px-6">
      <Folha className="w-full p-6">
        <h1 className="font-display text-2xl font-black uppercase tracking-tight text-tinta">
          {t('title')}
        </h1>
        <p className="mt-1 text-sm text-aco">{t('subtitle')}</p>

        <form onSubmit={onSubmit} className="mt-6 space-y-4">
          <TextField
            label={t('email')}
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            autoComplete="email"
            required
          />
          <TextField
            label={t('password')}
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete="current-password"
            required
          />
          {error ? <p className="text-sm text-reprova">{error}</p> : null}
          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-folha bg-conforme px-4 py-2.5 font-medium text-loza transition-opacity hover:opacity-90 disabled:opacity-60"
          >
            {loading ? t('loading') : t('submit')}
          </button>
        </form>
      </Folha>
    </main>
  );
}
