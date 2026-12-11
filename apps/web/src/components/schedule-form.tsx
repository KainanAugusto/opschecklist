'use client';

import { appLocale } from '@/lib/locale';
import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useQuery } from '@tanstack/react-query';
import { Folha } from '@opsck/ui';
import { apiFetch } from '@/lib/api';

type RecurrenceType = 'daily' | 'weekly' | 'monthly';
interface TemplateRow {
  id: string;
  name: string | null;
  archivedAt: string | null;
}
interface UnitRow {
  id: string;
  name: string;
  timezone: string;
}
interface Occurrence {
  scheduledDate: string;
  occurrenceLabel: string;
  windowOpensAt: string;
  windowClosesAt: string;
}
interface OccInput {
  key: string;
  label: string;
  start: string;
  end: string;
}

const inputCls =
  'w-full rounded-folha border border-aco/40 bg-loza px-3 py-2 text-sm text-tinta outline-none focus:border-conforme focus:ring-2 focus:ring-conforme/30';

export function ScheduleForm({ token }: { token: string | null }) {
  const t = useTranslations('scheduleEditor');
  const router = useRouter();

  const templatesQ = useQuery({
    queryKey: ['templates'],
    enabled: !!token,
    queryFn: () => apiFetch<{ data: TemplateRow[] }>('/templates', { token }),
  });
  const unitsQ = useQuery({
    queryKey: ['units'],
    enabled: !!token,
    queryFn: () => apiFetch<{ data: UnitRow[] }>('/units', { token }),
  });

  const [templateId, setTemplateId] = useState('');
  const [unitId, setUnitId] = useState('');
  const [type, setType] = useState<RecurrenceType>('daily');
  const [weekdays, setWeekdays] = useState<number[]>([1, 2, 3, 4, 5]);
  const [dayOfMonth, setDayOfMonth] = useState('1');
  const [occ, setOcc] = useState<OccInput[]>([
    { key: crypto.randomUUID(), label: t('defaultOccurrence'), start: '06:00', end: '09:00' },
  ]);
  const [tolerance, setTolerance] = useState('240');
  const [pauseText, setPauseText] = useState('');
  const [preview, setPreview] = useState<Occurrence[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const unitTz = useMemo(
    () => unitsQ.data?.data.find((u) => u.id === unitId)?.timezone ?? 'UTC',
    [unitsQ.data, unitId],
  );

  function buildRecurrence() {
    return {
      type,
      occurrences: occ.map((o) => ({
        label: o.label.trim() || t('fallbackOccurrence'),
        window: { start: o.start, end: o.end },
      })),
      ...(type === 'weekly' ? { weekdays } : {}),
      ...(type === 'monthly' ? { dayOfMonth: Number(dayOfMonth) } : {}),
      pauseDates: pauseText
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
    };
  }

  function fmt(iso: string) {
    return new Intl.DateTimeFormat(appLocale(), {
      timeZone: unitTz,
      dateStyle: 'short',
      timeStyle: 'short',
    }).format(new Date(iso));
  }

  async function doPreview() {
    setError(null);
    if (!unitId) {
      setError(t('saveError'));
      return;
    }
    try {
      const res = await apiFetch<{ data: Occurrence[] }>('/schedules/preview', {
        method: 'POST',
        token,
        body: {
          unitId,
          recurrence: buildRecurrence(),
          toleranceMinutes: Number(tolerance) || 240,
          days: 7,
        },
      });
      setPreview(res.data);
    } catch {
      setError(t('saveError'));
    }
  }

  async function save() {
    setError(null);
    if (!templateId || !unitId) {
      setError(t('saveError'));
      return;
    }
    setSaving(true);
    try {
      await apiFetch('/schedules', {
        method: 'POST',
        token,
        body: {
          templateId,
          unitId,
          recurrence: buildRecurrence(),
          toleranceMinutes: Number(tolerance) || 240,
          assigneeConfig: { anyOperator: true, sectorIds: [], roles: [], userIds: [] },
        },
      });
      router.push('/agendamentos');
    } catch {
      setError(t('saveError'));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="grid gap-8 lg:grid-cols-[1fr_320px]">
      <div className="space-y-5">
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block text-sm">
            <span className="mb-1 block font-medium text-tinta">{t('template')}</span>
            <select className={inputCls} value={templateId} onChange={(e) => setTemplateId(e.target.value)}>
              <option value="">{t('select')}</option>
              {templatesQ.data?.data
                .filter((tpl) => !tpl.archivedAt)
                .map((tpl) => (
                  <option key={tpl.id} value={tpl.id}>
                    {tpl.name}
                  </option>
                ))}
            </select>
          </label>
          <label className="block text-sm">
            <span className="mb-1 block font-medium text-tinta">{t('unit')}</span>
            <select className={inputCls} value={unitId} onChange={(e) => setUnitId(e.target.value)}>
              <option value="">{t('select')}</option>
              {unitsQ.data?.data.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name}
                </option>
              ))}
            </select>
          </label>
        </div>

        <label className="block text-sm">
          <span className="mb-1 block font-medium text-tinta">{t('recurrence')}</span>
          <select
            className={inputCls}
            value={type}
            onChange={(e) => setType(e.target.value as RecurrenceType)}
          >
            <option value="daily">{t('daily')}</option>
            <option value="weekly">{t('weekly')}</option>
            <option value="monthly">{t('monthly')}</option>
          </select>
        </label>

        {type === 'weekly' ? (
          <div className="text-sm">
            <span className="mb-1 block font-medium text-tinta">{t('weekdays')}</span>
            <div className="flex flex-wrap gap-2">
              {(t.raw('weekdayShort') as string[]).map((name, i) => {
                const on = weekdays.includes(i);
                return (
                  <button
                    key={i}
                    type="button"
                    onClick={() =>
                      setWeekdays((w) => (on ? w.filter((x) => x !== i) : [...w, i].sort()))
                    }
                    className={`rounded-folha border px-3 py-1.5 ${
                      on ? 'border-conforme bg-conforme/10 text-conforme' : 'border-aco/40 text-tinta'
                    }`}
                  >
                    {name}
                  </button>
                );
              })}
            </div>
          </div>
        ) : null}

        {type === 'monthly' ? (
          <label className="block text-sm">
            <span className="mb-1 block font-medium text-tinta">{t('dayOfMonth')}</span>
            <input
              className={`${inputCls} max-w-[120px]`}
              type="number"
              min={1}
              max={31}
              value={dayOfMonth}
              onChange={(e) => setDayOfMonth(e.target.value)}
            />
          </label>
        ) : null}

        <div className="text-sm">
          <span className="mb-1 block font-medium text-tinta">{t('occurrences')}</span>
          <div className="space-y-2">
            {occ.map((o) => (
              <div key={o.key} className="flex flex-wrap items-center gap-2">
                <input
                  className={`${inputCls} flex-1`}
                  placeholder={t('occurrenceLabel')}
                  value={o.label}
                  onChange={(e) =>
                    setOcc((list) => list.map((x) => (x.key === o.key ? { ...x, label: e.target.value } : x)))
                  }
                />
                <input
                  className={`${inputCls} w-28`}
                  type="time"
                  value={o.start}
                  onChange={(e) =>
                    setOcc((list) => list.map((x) => (x.key === o.key ? { ...x, start: e.target.value } : x)))
                  }
                />
                <input
                  className={`${inputCls} w-28`}
                  type="time"
                  value={o.end}
                  onChange={(e) =>
                    setOcc((list) => list.map((x) => (x.key === o.key ? { ...x, end: e.target.value } : x)))
                  }
                />
                {occ.length > 1 ? (
                  <button
                    type="button"
                    onClick={() => setOcc((list) => list.filter((x) => x.key !== o.key))}
                    className="px-2 text-aco hover:text-reprova"
                  >
                    ×
                  </button>
                ) : null}
              </div>
            ))}
          </div>
          <button
            type="button"
            onClick={() =>
              setOcc((list) => [
                ...list,
                { key: crypto.randomUUID(), label: '', start: '06:00', end: '09:00' },
              ])
            }
            className="mt-2 text-sm text-conforme hover:underline"
          >
            + {t('addOccurrence')}
          </button>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block text-sm">
            <span className="mb-1 block font-medium text-tinta">{t('tolerance')}</span>
            <input
              className={inputCls}
              type="number"
              min={0}
              value={tolerance}
              onChange={(e) => setTolerance(e.target.value)}
            />
          </label>
          <label className="block text-sm">
            <span className="mb-1 block font-medium text-tinta">{t('pauseDates')}</span>
            <input
              className={inputCls}
              placeholder="2026-12-25, 2026-01-01"
              value={pauseText}
              onChange={(e) => setPauseText(e.target.value)}
            />
          </label>
        </div>

        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={save}
            disabled={saving}
            className="rounded-folha bg-conforme px-5 py-2.5 font-medium text-loza hover:opacity-90 disabled:opacity-60"
          >
            {saving ? t('saving') : t('save')}
          </button>
          <button
            type="button"
            onClick={doPreview}
            className="rounded-folha border border-aco/40 px-4 py-2.5 text-sm text-tinta hover:bg-loza"
          >
            {t('previewBtn')}
          </button>
          {error ? <span className="text-sm text-reprova">{error}</span> : null}
        </div>
      </div>

      <aside className="lg:sticky lg:top-8 lg:self-start">
        <Folha className="p-4">
          <p className="mb-3 font-mono text-xs uppercase tracking-wide text-aco">
            {t('previewTitle')}
          </p>
          {preview == null ? (
            <p className="text-sm text-aco">{t('previewBtn')} →</p>
          ) : preview.length === 0 ? (
            <p className="text-sm text-aco">{t('previewEmpty')}</p>
          ) : (
            <ul className="space-y-2">
              {preview.slice(0, 7).map((o, i) => (
                <li key={i} className="border-b border-aco/10 pb-2 text-sm last:border-0">
                  <span className="font-medium text-tinta">{o.occurrenceLabel}</span>
                  <span className="block font-mono text-xs text-aco">{fmt(o.windowOpensAt)}</span>
                </li>
              ))}
            </ul>
          )}
        </Folha>
      </aside>
    </div>
  );
}
