'use client';

import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Folha } from '@opsck/ui';
import { apiFetch } from '@/lib/api';

const STEP_KEYS = ['unit', 'sectors', 'template', 'schedule', 'team'] as const;

interface OnboardingStatus {
  steps: Record<(typeof STEP_KEYS)[number], { done: boolean }>;
  completed: boolean;
  dismissed: boolean;
  activation: { activated: boolean };
}

/**
 * Checklist de progresso do onboarding (S01.2), visível no dashboard até
 * concluir ou dispensar. Reflete o progresso derivado pelo backend.
 */
export function OnboardingCard({ token }: { token: string | null }) {
  const t = useTranslations('onboarding');
  const qc = useQueryClient();

  const q = useQuery({
    queryKey: ['onboarding'],
    enabled: !!token,
    queryFn: () => apiFetch<OnboardingStatus>('/onboarding/status', { token }),
  });
  const dismiss = useMutation({
    mutationFn: () => apiFetch('/onboarding/dismiss', { method: 'POST', token }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['onboarding'] }),
  });

  const s = q.data;
  // Some quando concluído (com selo de ativação) ou dispensado.
  if (!s || s.dismissed || (s.completed && s.activation.activated)) return null;

  const doneCount = STEP_KEYS.filter((k) => s.steps[k].done).length;

  return (
    <Folha className="mb-6 border-l-4 border-conforme p-5">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 className="font-display text-lg font-bold uppercase tracking-wide text-tinta">
            {s.completed ? t('activatedBadge') : t('cardTitle')}
          </h2>
          <p className="mt-1 text-sm text-aco">
            {s.completed ? t('doneHint') : t('cardHint')} ·{' '}
            {t('cardStepsDone', { done: doneCount, total: STEP_KEYS.length })}
          </p>
        </div>
        <button onClick={() => dismiss.mutate()} className="text-xs text-aco hover:underline">
          {t('cardDismiss')}
        </button>
      </div>

      <div className="mt-4 flex flex-wrap gap-2">
        {STEP_KEYS.map((k) => (
          <span
            key={k}
            className={`rounded-folha border px-2.5 py-1 text-xs ${
              s.steps[k].done
                ? 'border-conforme/40 bg-conforme/10 text-conforme'
                : 'border-aco/30 text-aco'
            }`}
          >
            {s.steps[k].done ? '✓ ' : '○ '}
            {t(`step${cap(k)}`)}
          </span>
        ))}
      </div>

      {!s.completed ? (
        <Link
          href="/comecar"
          className="mt-4 inline-block rounded-folha bg-conforme px-4 py-2 text-sm font-medium text-loza hover:opacity-90"
        >
          {t('cardContinue')}
        </Link>
      ) : null}
    </Folha>
  );
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
