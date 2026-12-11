'use client';

import { appLocale } from '@/lib/locale';
import { useState, type FormEvent } from 'react';
import { useTranslations } from 'next-intl';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Folha, PillStatus, type PillTone } from '@opsck/ui';
import { ApiError, apiFetch } from '@/lib/api';
import { SelectField, TextField } from '@/components/form';

interface Unit {
  id: string;
  name: string;
}
interface KioskDevice {
  id: string;
  name: string;
  unit: { id: string; name: string };
  expiresAt: string;
  revokedAt: string | null;
  status: 'active' | 'expired' | 'revoked';
}

const statusTone: Record<KioskDevice['status'], PillTone> = {
  active: 'conforme',
  expired: 'janela',
  revoked: 'reprova',
};

const shortDate = (iso: string) =>
  new Intl.DateTimeFormat(appLocale(), { day: '2-digit', month: '2-digit', year: '2-digit' }).format(
    new Date(iso),
  );

/**
 * Gestão de dispositivos de quiosque (RN-A07, S01.4). O Gestor pareia um tablet,
 * vê o token UMA vez (para colar no quiosque) e revoga remotamente.
 */
export function KioskManager({ token }: { token: string | null }) {
  const t = useTranslations('kiosk');
  const qc = useQueryClient();

  const unitsQ = useQuery({
    queryKey: ['units'],
    enabled: !!token,
    queryFn: () => apiFetch<{ data: Unit[] }>('/units', { token }),
  });
  const devicesQ = useQuery({
    queryKey: ['kiosk-devices'],
    enabled: !!token,
    queryFn: () => apiFetch<{ data: KioskDevice[] }>('/kiosk/devices', { token }),
  });

  const [unitId, setUnitId] = useState('');
  const [name, setName] = useState('');
  const [issuedToken, setIssuedToken] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const provision = useMutation({
    mutationFn: () =>
      apiFetch<{ token: string; device: { id: string } }>('/kiosk/devices', {
        method: 'POST',
        token,
        body: { unitId: unitId || unitsQ.data?.data[0]?.id, name },
      }),
    onSuccess: (r) => {
      setIssuedToken(r.token);
      setError(null);
      setName('');
      void qc.invalidateQueries({ queryKey: ['kiosk-devices'] });
    },
    onError: (e) =>
      setError(e instanceof ApiError ? (e.problem.title ?? t('provisionError')) : t('provisionError')),
  });

  const revoke = useMutation({
    mutationFn: (id: string) => apiFetch(`/kiosk/devices/${id}`, { method: 'DELETE', token }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['kiosk-devices'] }),
  });

  function onProvision(e: FormEvent) {
    e.preventDefault();
    if (name.trim()) provision.mutate();
  }

  const devices = devicesQ.data?.data ?? [];

  return (
    <Folha className="p-5">
      <h2 className="font-display text-lg font-bold uppercase tracking-wide text-tinta">
        {t('title')}
      </h2>
      <p className="mt-1 text-sm text-aco">{t('subtitle')}</p>

      <form onSubmit={onProvision} className="mt-4 grid gap-3 sm:grid-cols-2">
        <TextField
          label={t('deviceName')}
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder={t('deviceNamePlaceholder')}
          required
        />
        <SelectField label={t('unit')} value={unitId} onChange={(e) => setUnitId(e.target.value)}>
          {unitsQ.data?.data.map((u) => (
            <option key={u.id} value={u.id}>
              {u.name}
            </option>
          ))}
        </SelectField>
        {error ? <p className="text-sm text-reprova sm:col-span-2">{error}</p> : null}
        <button
          type="submit"
          disabled={provision.isPending || !unitsQ.data?.data.length}
          className="rounded-folha bg-conforme px-4 py-2 font-medium text-loza hover:opacity-90 disabled:opacity-60 sm:col-span-2"
        >
          {provision.isPending ? t('provisionLoading') : t('provisionSubmit')}
        </button>
      </form>

      {issuedToken ? (
        <div className="mt-4 rounded-folha border border-dashed border-conforme/50 bg-conforme/5 p-3">
          <p className="text-xs font-semibold text-tinta">{t('tokenOnce')}</p>
          <code className="mt-1 block break-all font-mono text-xs text-tinta">{issuedToken}</code>
          <button
            onClick={() => navigator.clipboard?.writeText(issuedToken)}
            className="mt-2 rounded-folha border border-aco/30 px-2 py-1 text-xs text-tinta hover:bg-loza"
          >
            {t('copy')}
          </button>
        </div>
      ) : null}

      {devices.length > 0 ? (
        <ul className="mt-5 space-y-2">
          {devices.map((d) => (
            <li key={d.id} className="flex items-center justify-between gap-2 text-sm">
              <span className="min-w-0">
                <span className="font-medium text-tinta">{d.name}</span>
                <span className="ml-2 text-aco">
                  {d.unit.name} · {t('expiresAt', { date: shortDate(d.expiresAt) })}
                </span>
              </span>
              <span className="flex shrink-0 items-center gap-2">
                <PillStatus tone={statusTone[d.status]}>{t(`status_${d.status}`)}</PillStatus>
                {d.status === 'active' ? (
                  <button
                    onClick={() => revoke.mutate(d.id)}
                    disabled={revoke.isPending}
                    className="rounded-folha border border-reprova/40 px-2 py-1 text-xs text-reprova hover:bg-reprova/10 disabled:opacity-60"
                  >
                    {t('revoke')}
                  </button>
                ) : null}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-5 text-sm text-aco">{t('empty')}</p>
      )}
    </Folha>
  );
}
