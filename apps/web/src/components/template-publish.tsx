'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Folha, PillStatus } from '@opsck/ui';
import { apiFetch } from '@/lib/api';

interface Unit {
  id: string;
  name: string;
}
interface AuditEvent {
  action: string;
  diff: unknown;
  createdAt: string;
}

const actionKey: Record<string, string> = {
  'template.create': 'actionCreate',
  'template.version': 'actionVersion',
  'template.publish': 'actionPublish',
  'template.archive': 'actionArchive',
  'template.duplicate': 'actionDuplicate',
};

function versionSummary(diff: unknown): string | null {
  if (!diff || typeof diff !== 'object') return null;
  const d = diff as { from?: number; to?: number; added?: unknown; removed?: unknown };
  if (d.to == null) return null;
  const added = Array.isArray(d.added) ? d.added.length : 0;
  const removed = Array.isArray(d.removed) ? d.removed.length : 0;
  return `v${d.from ?? 0} → v${d.to}  (+${added} / −${removed})`;
}

/** S02.2 — publicar em unidades + histórico de versões (diff da auditoria). */
export function TemplatePublish({
  templateId,
  token,
  initialUnitIds,
}: {
  templateId: string;
  token: string | null;
  initialUnitIds: string[];
}) {
  const t = useTranslations('publish');
  const qc = useQueryClient();
  const [selected, setSelected] = useState<string[]>(initialUnitIds);

  const unitsQ = useQuery({
    queryKey: ['units'],
    enabled: !!token,
    queryFn: () => apiFetch<{ data: Unit[] }>('/units', { token }),
  });
  const auditQ = useQuery({
    queryKey: ['template-audit', templateId],
    enabled: !!token,
    queryFn: () => apiFetch<{ data: AuditEvent[] }>(`/templates/${templateId}/audit`, { token }),
  });

  const publish = useMutation({
    mutationFn: () =>
      apiFetch(`/templates/${templateId}/publish`, {
        method: 'POST',
        token,
        body: { publications: selected.map((unitId) => ({ unitId })) },
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['templates'] });
      void qc.invalidateQueries({ queryKey: ['template-audit', templateId] });
    },
  });

  function toggle(id: string) {
    setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));
  }

  return (
    <div className="mt-8 grid gap-6 md:grid-cols-2">
      <Folha className="p-5">
        <h2 className="font-display text-lg font-bold uppercase tracking-wide text-tinta">
          {t('title')}
        </h2>
        <p className="mt-1 text-sm text-aco">{t('subtitle')}</p>
        <div className="mt-4 space-y-2">
          {unitsQ.data?.data.length ? (
            unitsQ.data.data.map((u) => (
              <label key={u.id} className="flex items-center gap-2 text-sm text-tinta">
                <input
                  type="checkbox"
                  checked={selected.includes(u.id)}
                  onChange={() => toggle(u.id)}
                />
                {u.name}
              </label>
            ))
          ) : (
            <p className="text-sm text-aco">{t('noUnits')}</p>
          )}
        </div>
        <div className="mt-4 flex items-center gap-2">
          <button
            type="button"
            onClick={() => publish.mutate()}
            disabled={publish.isPending}
            className="rounded-folha bg-conforme px-4 py-2 font-medium text-loza hover:opacity-90 disabled:opacity-60"
          >
            {publish.isPending ? t('publishing') : t('button')}
          </button>
          {publish.isSuccess ? <PillStatus tone="conforme">{t('published')}</PillStatus> : null}
        </div>
      </Folha>

      <Folha className="p-5">
        <h2 className="font-display text-lg font-bold uppercase tracking-wide text-tinta">
          {t('historyTitle')}
        </h2>
        <ul className="mt-4 space-y-2 text-sm">
          {auditQ.data?.data.map((e, i) => (
            <li
              key={`${e.action}-${e.createdAt}-${i}`}
              className="flex items-baseline justify-between gap-2 border-b border-aco/10 pb-2 last:border-0"
            >
              <span className="text-tinta">{t(actionKey[e.action] ?? 'actionCreate')}</span>
              <span className="font-mono text-xs text-aco">
                {versionSummary(e.diff) ?? new Date(e.createdAt).toLocaleString()}
              </span>
            </li>
          ))}
        </ul>
      </Folha>
    </div>
  );
}
