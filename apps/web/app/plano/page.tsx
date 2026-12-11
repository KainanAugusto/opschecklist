'use client';

import { appLocale } from '@/lib/locale';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Folha, PillStatus, type PillTone } from '@opsck/ui';
import { ApiError, apiFetch } from '@/lib/api';
import { useSession } from '@/lib/session';

type Plan = 'free' | 'starter' | 'pro';
type AccountStatus = 'active' | 'read_only' | 'archived';

interface BillingStatus {
  plan: Plan;
  accountStatus: AccountStatus;
  exceeded: string[];
  trialEndsAt: string | null;
  trialUsed: boolean;
  limits: {
    maxUnits: number | null;
    maxActiveChecklists: number | null;
    maxUsers: number | null;
    pdfExport: boolean;
  };
  usage: { units: number; activeChecklists: number; users: number };
  monthlyPriceUsd: number;
  subscription: { status: string; currentPeriodEnd: string | null; unitQuantity: number } | null;
  stripeConfigured: boolean;
}
interface Me {
  role: 'admin' | 'manager' | 'operator';
}

const statusTone: Record<AccountStatus, PillTone> = {
  active: 'conforme',
  read_only: 'janela',
  archived: 'reprova',
};
const day = (iso: string) =>
  new Intl.DateTimeFormat(appLocale(), { dateStyle: 'medium' }).format(new Date(iso));

export default function PlanoPage() {
  const t = useTranslations('plan');
  const router = useRouter();
  const { token, ready } = useSession();
  const qc = useQueryClient();
  const enabled = ready && !!token;
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (ready && !token) router.replace('/entrar');
  }, [ready, token, router]);

  const meQ = useQuery({
    queryKey: ['me'],
    enabled,
    queryFn: () => apiFetch<Me>('/auth/me', { token }),
  });
  const statusQ = useQuery({
    queryKey: ['billing-status'],
    enabled: enabled && meQ.data?.role === 'admin',
    queryFn: () => apiFetch<BillingStatus>('/billing/status', { token }),
  });

  const trial = useMutation({
    mutationFn: () => apiFetch<BillingStatus>('/billing/trial', { method: 'POST', token }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['billing-status'] }),
    onError: (e) =>
      setError(e instanceof ApiError ? (e.problem.title ?? t('actionError')) : t('actionError')),
  });
  const checkout = useMutation({
    mutationFn: (plan: 'starter' | 'pro') =>
      apiFetch<{ url: string }>('/billing/checkout', { method: 'POST', token, body: { plan } }),
    onSuccess: (r) => {
      window.location.href = r.url; // redireciona ao Stripe Checkout
    },
    onError: (e) =>
      setError(e instanceof ApiError ? (e.problem.title ?? t('actionError')) : t('actionError')),
  });
  const portal = useMutation({
    mutationFn: () => apiFetch<{ url: string }>('/billing/portal', { method: 'POST', token }),
    onSuccess: (r) => {
      window.location.href = r.url;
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

  const s = statusQ.data;
  const limit = (v: number | null) => (v === null ? t('unlimited') : String(v));
  const hasSub = s?.subscription != null && s.subscription.status !== 'canceled';

  return (
    <main className="mx-auto max-w-3xl px-6 py-10">
      <Link href="/equipe" className="text-xs text-aco hover:underline">
        {t('back')}
      </Link>
      <h1 className="mt-1 font-display text-3xl font-black uppercase tracking-tight text-tinta">
        {t('title')}
      </h1>
      <p className="mt-1 text-sm text-aco">{t('subtitle')}</p>

      {statusQ.isLoading ? (
        <p className="mt-6 text-aco">{t('loading')}</p>
      ) : statusQ.isError || !s ? (
        <p className="mt-6 text-reprova">{t('loadError')}</p>
      ) : (
        <>
          {/* Banner de degradação (RN-I03/I05). */}
          {s.accountStatus !== 'active' ? (
            <div className="mt-6 rounded-folha border-l-4 border-reprova bg-reprova/5 p-4 text-sm text-tinta">
              {s.accountStatus === 'archived' ? t('archivedBanner') : t('readOnlyBanner')}
            </div>
          ) : null}

          <Folha className="mt-6 p-6">
            <div className="flex items-center justify-between">
              <div>
                <p className="font-mono text-[11px] uppercase tracking-wide text-aco">
                  {t('currentPlan')}
                </p>
                <p className="mt-1 font-display text-3xl font-black uppercase text-tinta">
                  {s.plan}
                </p>
                {s.trialEndsAt && s.plan === 'pro' && !hasSub ? (
                  <p className="mt-1 text-sm text-janela">
                    {t('trialActive', { date: day(s.trialEndsAt) })}
                  </p>
                ) : null}
              </div>
              <PillStatus tone={statusTone[s.accountStatus]}>
                {t(`status_${s.accountStatus}`)}
              </PillStatus>
            </div>

            {/* Uso × limites (RN-I02). */}
            <div className="mt-6 grid grid-cols-3 gap-3">
              <Usage
                label={t('units')}
                used={s.usage.units}
                max={limit(s.limits.maxUnits)}
                over={s.exceeded.includes('units')}
              />
              <Usage
                label={t('checklists')}
                used={s.usage.activeChecklists}
                max={limit(s.limits.maxActiveChecklists)}
                over={s.exceeded.includes('activeChecklists')}
              />
              <Usage
                label={t('users')}
                used={s.usage.users}
                max={limit(s.limits.maxUsers)}
                over={s.exceeded.includes('users')}
              />
            </div>
          </Folha>

          {error ? <p className="mt-4 text-sm text-reprova">{error}</p> : null}

          {/* Ações. */}
          <div className="mt-6 flex flex-wrap gap-3">
            {s.plan === 'free' && !s.trialUsed ? (
              <button
                onClick={() => trial.mutate()}
                disabled={trial.isPending}
                className="rounded-folha bg-conforme px-5 py-3 font-medium text-loza shadow-folha hover:opacity-90 disabled:opacity-60"
              >
                {trial.isPending ? t('trialStarting') : t('trialCta')}
              </button>
            ) : null}

            {hasSub ? (
              <button
                onClick={() => portal.mutate()}
                disabled={portal.isPending || !s.stripeConfigured}
                className="rounded-folha bg-tinta px-5 py-3 font-medium text-loza hover:opacity-90 disabled:opacity-60"
              >
                {t('manage')}
              </button>
            ) : (
              <>
                <button
                  onClick={() => checkout.mutate('starter')}
                  disabled={checkout.isPending || !s.stripeConfigured}
                  className="rounded-folha border border-aco/30 px-5 py-3 font-medium text-tinta hover:bg-loza disabled:opacity-60"
                >
                  {t('upgradeStarter')}
                </button>
                <button
                  onClick={() => checkout.mutate('pro')}
                  disabled={checkout.isPending || !s.stripeConfigured}
                  className="rounded-folha bg-conforme px-5 py-3 font-medium text-loza shadow-folha hover:opacity-90 disabled:opacity-60"
                >
                  {t('upgradePro')}
                </button>
              </>
            )}
          </div>

          {!s.stripeConfigured ? <p className="mt-3 text-xs text-aco">{t('stripeOff')}</p> : null}
          {s.trialUsed && s.plan === 'free' ? (
            <p className="mt-2 text-xs text-aco">{t('trialUsed')}</p>
          ) : null}
        </>
      )}
    </main>
  );
}

function Usage({
  label,
  used,
  max,
  over,
}: {
  label: string;
  used: number;
  max: string;
  over: boolean;
}) {
  return (
    <div className="rounded-folha border border-aco/20 p-3">
      <p className="font-mono text-[10px] uppercase tracking-wide text-aco">{label}</p>
      <p
        className={`mt-1 font-display text-xl font-black tabular-nums ${over ? 'text-reprova' : 'text-tinta'}`}
      >
        {used}
        <span className="text-sm font-normal text-aco"> / {max}</span>
      </p>
    </div>
  );
}
