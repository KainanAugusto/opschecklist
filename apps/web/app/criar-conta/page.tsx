'use client';

import { useEffect, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { Folha } from '@opsck/ui';
import { ApiError, apiFetch } from '@/lib/api';
import { useSession } from '@/lib/session';
import { TextField } from '@/components/form';

const FUNNEL_KEY = 'opsck_funnel';

interface FunnelChecklist {
  title: string;
  items: { label: string; type: string; critical?: boolean }[];
}

export default function CriarContaPage() {
  const t = useTranslations('signup');
  const router = useRouter();
  const { setToken } = useSession();

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [orgName, setOrgName] = useState('');
  const [unitName, setUnitName] = useState('');
  const [timezone, setTimezone] = useState('America/Sao_Paulo');
  const [funnel, setFunnel] = useState<FunnelChecklist | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  // Continuidade do funil (RN-K02): checklist gerado sem login → importado aqui.
  useEffect(() => {
    try {
      setTimezone(Intl.DateTimeFormat().resolvedOptions().timeZone || 'America/Sao_Paulo');
      const raw = localStorage.getItem(FUNNEL_KEY);
      if (raw) setFunnel(JSON.parse(raw) as FunnelChecklist);
    } catch {
      // ignore
    }
  }, []);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<{ accessToken: string }>('/auth/register', {
        method: 'POST',
        body: {
          name,
          email,
          password,
          organizationName: orgName,
          unitName,
          timezone,
          ...(funnel ? { importChecklist: funnel } : {}),
        },
      });
      setToken(res.accessToken);
      localStorage.removeItem(FUNNEL_KEY);
      router.push('/comecar'); // segue direto para o wizard de onboarding (S01.2)
    } catch (err) {
      setError(err instanceof ApiError ? (err.problem.title ?? t('error')) : t('error'));
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="mx-auto flex min-h-dvh max-w-md items-center px-6 py-10">
      <Folha className="w-full p-6">
        <h1 className="font-display text-2xl font-black uppercase tracking-tight text-tinta">
          {t('title')}
        </h1>
        <p className="mt-1 text-sm text-aco">{t('subtitle')}</p>

        {funnel ? (
          <p className="mt-4 rounded-folha border-l-4 border-conforme bg-conforme/5 p-3 text-sm text-tinta">
            {t('funnelNote', { title: funnel.title })}
          </p>
        ) : null}

        <form onSubmit={onSubmit} className="mt-6 space-y-3">
          <TextField
            label={t('name')}
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
          />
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
            autoComplete="new-password"
            minLength={8}
            required
          />
          <TextField
            label={t('orgName')}
            value={orgName}
            onChange={(e) => setOrgName(e.target.value)}
            required
          />
          <TextField
            label={t('unitName')}
            value={unitName}
            onChange={(e) => setUnitName(e.target.value)}
            required
          />
          <TextField
            label={t('timezone')}
            value={timezone}
            onChange={(e) => setTimezone(e.target.value)}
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

        <p className="mt-4 text-center text-sm text-aco">
          {t('haveAccount')}{' '}
          <Link href="/entrar" className="text-conforme hover:underline">
            {t('login')}
          </Link>
        </p>
      </Folha>
    </main>
  );
}
