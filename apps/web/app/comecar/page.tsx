'use client';

import { useEffect, useMemo, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Folha, PillStatus } from '@opsck/ui';
import { ApiError, apiFetch } from '@/lib/api';
import { useSession } from '@/lib/session';
import { SelectField, TextField } from '@/components/form';

interface Unit {
  id: string;
  name: string;
  timezone: string;
  sectors: { id: string; name: string }[];
}
interface LibraryItem {
  id: string;
  segment: string;
  title: string;
  description: string;
  itemCount: number;
}
interface TemplateRow {
  id: string;
  name: string | null;
  archivedAt: string | null;
}
interface OnboardingStatus {
  steps: {
    unit: { done: boolean };
    sectors: { done: boolean; count: number };
    template: { done: boolean; count: number };
    schedule: { done: boolean; count: number };
    team: { done: boolean; count: number };
  };
  completed: boolean;
  dismissed: boolean;
}
interface Me {
  role: 'admin' | 'manager' | 'operator';
}

const STEP_KEYS = ['unit', 'sectors', 'template', 'schedule', 'team'] as const;
type StepKey = (typeof STEP_KEYS)[number];

export default function ComecarPage() {
  const t = useTranslations('onboarding');
  const router = useRouter();
  const { token, ready } = useSession();
  const qc = useQueryClient();
  const enabled = ready && !!token;

  const [step, setStep] = useState(0);
  const [initialized, setInitialized] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (ready && !token) router.replace('/entrar');
  }, [ready, token, router]);

  const meQ = useQuery({
    queryKey: ['me'],
    enabled,
    queryFn: () => apiFetch<Me>('/auth/me', { token }),
  });
  useEffect(() => {
    if (meQ.data && meQ.data.role === 'operator') router.replace('/fila');
  }, [meQ.data, router]);

  const statusQ = useQuery({
    queryKey: ['onboarding'],
    enabled,
    queryFn: () => apiFetch<OnboardingStatus>('/onboarding/status', { token }),
  });
  const unitsQ = useQuery({
    queryKey: ['units'],
    enabled,
    queryFn: () => apiFetch<{ data: Unit[] }>('/units', { token }),
  });
  const libraryQ = useQuery({
    queryKey: ['library'],
    enabled,
    queryFn: () => apiFetch<{ data: LibraryItem[] }>('/public-library', { token }),
  });
  const templatesQ = useQuery({
    queryKey: ['templates'],
    enabled,
    queryFn: () => apiFetch<{ data: TemplateRow[] }>('/templates', { token }),
  });

  const unit = unitsQ.data?.data[0];
  const status = statusQ.data;

  // Retomável: na 1ª carga, pula para o primeiro passo ainda não concluído.
  useEffect(() => {
    if (!initialized && status) {
      const idx = STEP_KEYS.findIndex((k) => !status.steps[k].done);
      setStep(idx === -1 ? STEP_KEYS.length : idx < 0 ? 0 : idx);
      setInitialized(true);
    }
  }, [status, initialized]);

  const [unitName, setUnitName] = useState('');
  const [unitTz, setUnitTz] = useState('');
  useEffect(() => {
    if (unit) {
      setUnitName((v) => v || unit.name);
      setUnitTz((v) => v || unit.timezone);
    }
  }, [unit]);

  const [sectorName, setSectorName] = useState('');
  const [templateId, setTemplateId] = useState<string | null>(null);
  const [templateName, setTemplateName] = useState<string | null>(null);
  const [schLabel, setSchLabel] = useState('Abertura');
  const [schStart, setSchStart] = useState('06:00');
  const [schEnd, setSchEnd] = useState('09:00');
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState<'manager' | 'operator'>('operator');

  const scheduleTemplateId = useMemo(() => {
    if (templateId) return templateId;
    return templatesQ.data?.data.find((x) => !x.archivedAt)?.id ?? null;
  }, [templateId, templatesQ.data]);

  const invalidate = () => {
    void qc.invalidateQueries({ queryKey: ['onboarding'] });
    void qc.invalidateQueries({ queryKey: ['units'] });
    void qc.invalidateQueries({ queryKey: ['templates'] });
  };
  const fail = (e: unknown) =>
    setError(e instanceof ApiError ? (e.problem.title ?? t('error')) : t('error'));

  // — mutations (cada passo usa endpoints já existentes) —
  const saveUnit = useMutation({
    mutationFn: () =>
      apiFetch(`/units/${unit!.id}`, {
        method: 'PATCH',
        token,
        body: { name: unitName, timezone: unitTz },
      }),
    onSuccess: () => {
      setError(null);
      invalidate();
      goNext();
    },
    onError: fail,
  });
  const addSector = useMutation({
    mutationFn: () =>
      apiFetch(`/units/${unit!.id}/sectors`, { method: 'POST', token, body: { name: sectorName } }),
    onSuccess: () => {
      setSectorName('');
      setError(null);
      invalidate();
    },
    onError: fail,
  });
  const delSector = useMutation({
    mutationFn: (sectorId: string) =>
      apiFetch(`/units/${unit!.id}/sectors/${sectorId}`, { method: 'DELETE', token }),
    onSuccess: () => invalidate(),
  });
  const importTemplate = useMutation({
    mutationFn: async (item: LibraryItem) => {
      const res = await apiFetch<{ templateId: string }>(`/public-library/${item.id}/import`, {
        method: 'POST',
        token,
      });
      // Publica na unidade (RN-C01) para virar checklist ativo e agendável.
      await apiFetch(`/templates/${res.templateId}/publish`, {
        method: 'POST',
        token,
        body: { publications: [{ unitId: unit!.id }] },
      });
      return { id: res.templateId, name: item.title };
    },
    onSuccess: (r) => {
      setTemplateId(r.id);
      setTemplateName(r.name);
      setError(null);
      setNotice(t('templateImported', { name: r.name }));
      invalidate();
    },
    onError: fail,
  });
  const createSchedule = useMutation({
    mutationFn: () =>
      apiFetch('/schedules', {
        method: 'POST',
        token,
        body: {
          templateId: scheduleTemplateId,
          unitId: unit!.id,
          recurrence: {
            type: 'daily',
            occurrences: [{ label: schLabel, window: { start: schStart, end: schEnd } }],
            pauseDates: [],
          },
          toleranceMinutes: 240,
          assigneeConfig: { anyOperator: true, sectorIds: [], roles: [], userIds: [] },
        },
      }),
    onSuccess: () => {
      setError(null);
      setNotice(t('scheduleCreated'));
      invalidate();
      goNext();
    },
    onError: fail,
  });
  const invite = useMutation({
    mutationFn: () =>
      apiFetch('/invites', {
        method: 'POST',
        token,
        body: { email: inviteEmail, role: inviteRole, unitIds: unit ? [unit.id] : [] },
      }),
    onSuccess: () => {
      setInviteEmail('');
      setError(null);
      setNotice(t('teamInvited'));
      invalidate();
    },
    onError: fail,
  });
  const dismiss = useMutation({
    mutationFn: () => apiFetch('/onboarding/dismiss', { method: 'POST', token }),
    onSuccess: () => router.push('/painel'),
  });

  const total = STEP_KEYS.length;
  const done = step >= total;
  const goNext = () => {
    setNotice(null);
    setStep((s) => Math.min(s + 1, total));
  };
  const goTo = (i: number) => {
    setNotice(null);
    setError(null);
    setStep(i);
  };

  if (!ready) return <p className="p-8 text-aco">{t('loading')}</p>;
  if (!token) return null;

  const stepDone = (k: StepKey) => status?.steps[k].done ?? false;

  return (
    <main className="mx-auto max-w-2xl px-6 py-10">
      <header className="flex items-start justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-black uppercase tracking-tight text-tinta">
            {t('title')}
          </h1>
          <p className="mt-1 text-sm text-aco">{t('subtitle')}</p>
        </div>
        <button onClick={() => dismiss.mutate()} className="text-xs text-aco hover:underline">
          {t('skip')}
        </button>
      </header>

      {/* Stepper clicável — retomar clicando o passo desejado. */}
      <nav className="mt-6 flex flex-wrap gap-2">
        {STEP_KEYS.map((k, i) => (
          <button
            key={k}
            onClick={() => goTo(i)}
            className={`rounded-folha border px-3 py-1.5 text-xs font-medium transition-colors ${
              i === step
                ? 'border-conforme bg-conforme text-loza'
                : stepDone(k)
                  ? 'border-conforme/40 bg-conforme/10 text-conforme'
                  : 'border-aco/30 text-tinta hover:bg-loza'
            }`}
          >
            {stepDone(k) ? '✓ ' : `${i + 1}. `}
            {t(`step${cap(k)}`)}
          </button>
        ))}
      </nav>

      <Folha className="mt-6 p-6">
        {done ? (
          <DoneStep t={t} />
        ) : step === 0 ? (
          <section className="space-y-4">
            <StepHead t={t} title="unitTitle" hint="unitHint" />
            <TextField
              label={t('unitName')}
              value={unitName}
              onChange={(e) => setUnitName(e.target.value)}
            />
            <TextField
              label={t('unitTimezone')}
              value={unitTz}
              onChange={(e) => setUnitTz(e.target.value)}
            />
            <PrimaryBtn
              onClick={() => saveUnit.mutate()}
              pending={saveUnit.isPending}
              label={t('next')}
              t={t}
            />
          </section>
        ) : step === 1 ? (
          <section className="space-y-4">
            <StepHead t={t} title="sectorsTitle" hint="sectorsHint" />
            <div className="flex flex-wrap gap-2">
              {unit && unit.sectors.length > 0 ? (
                unit.sectors.map((s) => (
                  <span
                    key={s.id}
                    className="inline-flex items-center gap-1 rounded-folha border border-aco/30 px-2 py-1 text-sm text-tinta"
                  >
                    {s.name}
                    <button
                      onClick={() => delSector.mutate(s.id)}
                      className="text-aco hover:text-reprova"
                      aria-label={t('removeSector')}
                    >
                      ×
                    </button>
                  </span>
                ))
              ) : (
                <span className="text-sm text-aco">{t('sectorsEmpty')}</span>
              )}
            </div>
            <form
              onSubmit={(e: FormEvent) => {
                e.preventDefault();
                if (sectorName.trim()) addSector.mutate();
              }}
              className="flex items-end gap-2"
            >
              <div className="flex-1">
                <TextField
                  label={t('sectorsTitle')}
                  placeholder={t('sectorPlaceholder')}
                  value={sectorName}
                  onChange={(e) => setSectorName(e.target.value)}
                />
              </div>
              <button
                type="submit"
                disabled={addSector.isPending || !sectorName.trim()}
                className="rounded-folha border border-aco/30 px-4 py-2 text-sm text-tinta hover:bg-loza disabled:opacity-50"
              >
                {t('sectorAdd')}
              </button>
            </form>
            <StepNav t={t} onNext={goNext} optional />
          </section>
        ) : step === 2 ? (
          <section className="space-y-4">
            <StepHead t={t} title="templateTitle" hint="templateHint" />
            {templateName ? <PillStatus tone="conforme">✓ {templateName}</PillStatus> : null}
            <div className="space-y-2">
              {libraryQ.data?.data.map((item) => (
                <Folha key={item.id} className="flex items-center justify-between p-3">
                  <div>
                    <p className="font-medium text-tinta">{item.title}</p>
                    <p className="text-xs text-aco">
                      {item.segment} · {t('templateItems', { count: item.itemCount })}
                    </p>
                  </div>
                  <button
                    onClick={() => importTemplate.mutate(item)}
                    disabled={importTemplate.isPending}
                    className="rounded-folha bg-conforme px-3 py-1.5 text-sm font-medium text-loza hover:opacity-90 disabled:opacity-60"
                  >
                    {t('templateImport')}
                  </button>
                </Folha>
              ))}
              {libraryQ.data?.data.length === 0 ? <p className="text-sm text-aco">—</p> : null}
            </div>
            <StepNav t={t} onNext={goNext} disabled={!stepDone('template') && !templateId} />
          </section>
        ) : step === 3 ? (
          <section className="space-y-4">
            <StepHead t={t} title="scheduleTitle" hint="scheduleHint" />
            {!scheduleTemplateId ? (
              <p className="text-sm text-reprova">{t('scheduleNeedsTemplate')}</p>
            ) : (
              <>
                <TextField
                  label={t('scheduleLabel')}
                  value={schLabel}
                  onChange={(e) => setSchLabel(e.target.value)}
                />
                <div className="grid grid-cols-2 gap-3">
                  <TextField
                    label={t('scheduleStart')}
                    type="time"
                    value={schStart}
                    onChange={(e) => setSchStart(e.target.value)}
                  />
                  <TextField
                    label={t('scheduleEnd')}
                    type="time"
                    value={schEnd}
                    onChange={(e) => setSchEnd(e.target.value)}
                  />
                </div>
                <PrimaryBtn
                  onClick={() => createSchedule.mutate()}
                  pending={createSchedule.isPending}
                  label={t('scheduleCreate')}
                  t={t}
                />
              </>
            )}
          </section>
        ) : (
          <section className="space-y-4">
            <StepHead t={t} title="teamTitle" hint="teamHint" />
            <form
              onSubmit={(e: FormEvent) => {
                e.preventDefault();
                if (inviteEmail.trim()) invite.mutate();
              }}
              className="space-y-3"
            >
              <TextField
                label={t('teamEmail')}
                type="email"
                value={inviteEmail}
                onChange={(e) => setInviteEmail(e.target.value)}
              />
              <SelectField
                label={t('teamRole')}
                value={inviteRole}
                onChange={(e) => setInviteRole(e.target.value as 'manager' | 'operator')}
              >
                <option value="operator">{t('roleOperator')}</option>
                <option value="manager">{t('roleManager')}</option>
              </SelectField>
              <button
                type="submit"
                disabled={invite.isPending || !inviteEmail.trim()}
                className="rounded-folha border border-aco/30 px-4 py-2 text-sm text-tinta hover:bg-loza disabled:opacity-50"
              >
                {t('teamInvite')}
              </button>
            </form>
            <StepNav t={t} onNext={goNext} nextLabel={t('finish')} optional />
          </section>
        )}

        {notice ? <p className="mt-4 text-sm text-conforme">{notice}</p> : null}
        {error ? <p className="mt-4 text-sm text-reprova">{error}</p> : null}
      </Folha>
    </main>
  );
}

function StepHead({
  t,
  title,
  hint,
}: {
  t: ReturnType<typeof useTranslations>;
  title: string;
  hint: string;
}) {
  return (
    <div>
      <h2 className="font-display text-xl font-bold uppercase tracking-wide text-tinta">
        {t(title)}
      </h2>
      <p className="mt-1 text-sm text-aco">{t(hint)}</p>
    </div>
  );
}

function PrimaryBtn({
  onClick,
  pending,
  label,
  t,
}: {
  onClick: () => void;
  pending: boolean;
  label: string;
  t: ReturnType<typeof useTranslations>;
}) {
  return (
    <button
      onClick={onClick}
      disabled={pending}
      className="rounded-folha bg-conforme px-5 py-2.5 font-medium text-loza shadow-folha hover:opacity-90 disabled:opacity-60"
    >
      {pending ? t('saving') : label}
    </button>
  );
}

function StepNav({
  t,
  onNext,
  optional,
  disabled,
  nextLabel,
}: {
  t: ReturnType<typeof useTranslations>;
  onNext: () => void;
  optional?: boolean;
  disabled?: boolean;
  nextLabel?: string;
}) {
  return (
    <div className="flex items-center gap-3">
      <button
        onClick={onNext}
        disabled={disabled}
        className="rounded-folha bg-conforme px-5 py-2.5 font-medium text-loza shadow-folha hover:opacity-90 disabled:opacity-40"
      >
        {nextLabel ?? t('next')}
      </button>
      {optional ? (
        <button onClick={onNext} className="text-sm text-aco hover:underline">
          {t('skip')}
        </button>
      ) : null}
    </div>
  );
}

function DoneStep({ t }: { t: ReturnType<typeof useTranslations> }) {
  return (
    <section className="space-y-4 text-center">
      <h2 className="font-display text-2xl font-black uppercase tracking-tight text-conforme">
        {t('doneTitle')}
      </h2>
      <p className="text-sm text-aco">{t('doneHint')}</p>
      <div className="flex justify-center gap-3">
        <Link
          href="/painel"
          className="rounded-folha bg-conforme px-5 py-3 font-medium text-loza shadow-folha hover:opacity-90"
        >
          {t('goToDashboard')}
        </Link>
        <Link
          href="/fila"
          className="rounded-folha border border-aco/30 px-5 py-3 font-medium text-tinta hover:bg-loza"
        >
          {t('goToQueue')}
        </Link>
      </div>
    </section>
  );
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
