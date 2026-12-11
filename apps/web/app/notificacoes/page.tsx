'use client';

import { appLocale } from '@/lib/locale';
import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Folha } from '@opsck/ui';
import { apiFetch } from '@/lib/api';
import { useRequireAuth } from '@/lib/use-require-auth';
import { enablePush } from '@/lib/push';

interface NotificationRow {
  id: string;
  type: string;
  link: string | null;
  readAt: string | null;
  createdAt: string;
}
interface Pref {
  eventType: string;
  push: boolean;
  email: boolean;
}

const KNOWN_EVENTS = new Set([
  'window.open',
  'execution.expiring',
  'execution.missed',
  'issue.created',
  'issue.assigned',
  'issue.overdue',
  'digest.daily',
]);

const dt = (iso: string) =>
  new Intl.DateTimeFormat(appLocale(), { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }).format(
    new Date(iso),
  );

export default function NotificacoesPage() {
  const t = useTranslations('notifications');
  const router = useRouter();
  const { token, ready } = useRequireAuth();
  const qc = useQueryClient();
  const enabled = ready && !!token;
  const [tab, setTab] = useState<'inbox' | 'prefs'>('inbox');
  const [pushMsg, setPushMsg] = useState<string | null>(null);

  const eventLabel = (type: string) => (KNOWN_EVENTS.has(type) ? t(`event_${type}`) : type);

  const listQ = useQuery({
    queryKey: ['notifications'],
    enabled,
    queryFn: () => apiFetch<{ data: NotificationRow[] }>('/notifications', { token }),
  });
  const prefsQ = useQuery({
    queryKey: ['notification-prefs'],
    enabled: enabled && tab === 'prefs',
    queryFn: () => apiFetch<{ data: Pref[] }>('/notifications/preferences', { token }),
  });

  const invalidate = () => {
    void qc.invalidateQueries({ queryKey: ['notifications'] });
    void qc.invalidateQueries({ queryKey: ['notifications-unread'] });
  };
  const markRead = useMutation({
    mutationFn: (id: string) => apiFetch(`/notifications/${id}/read`, { method: 'PATCH', token }),
    onSuccess: invalidate,
  });
  const markAll = useMutation({
    mutationFn: () => apiFetch('/notifications/read-all', { method: 'POST', token }),
    onSuccess: invalidate,
  });
  const setPref = useMutation({
    mutationFn: (p: Pref) => apiFetch('/notifications/preferences', { method: 'PATCH', token, body: p }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['notification-prefs'] }),
  });

  function openNotification(n: NotificationRow) {
    if (!n.readAt) markRead.mutate(n.id);
    if (n.link) router.push(n.link);
  }

  async function onEnablePush() {
    setPushMsg(null);
    const r = await enablePush(token);
    setPushMsg(r.ok ? t('pushEnabled') : t(`push_${r.reason}`));
  }

  if (!ready) return <p className="p-8 text-aco">{t('loading')}</p>;
  if (!token) return null;

  const items = listQ.data?.data ?? [];

  return (
    <main className="mx-auto max-w-2xl px-6 py-10">
      <header className="flex items-center justify-between">
        <div>
          <Link href="/fila" className="text-xs text-aco hover:underline">
            {t('back')}
          </Link>
          <h1 className="mt-1 font-display text-3xl font-black uppercase tracking-tight text-tinta">
            {t('title')}
          </h1>
        </div>
        {tab === 'inbox' && items.some((n) => !n.readAt) ? (
          <button
            onClick={() => markAll.mutate()}
            className="rounded-folha border border-aco/30 px-3 py-1.5 text-sm text-tinta hover:bg-loza"
          >
            {t('markAll')}
          </button>
        ) : null}
      </header>

      <div className="mt-5 flex gap-2">
        {(['inbox', 'prefs'] as const).map((k) => (
          <button
            key={k}
            onClick={() => setTab(k)}
            className={`rounded-pill px-4 py-1.5 text-sm font-medium ${
              tab === k ? 'bg-tinta text-loza' : 'border border-aco/30 text-tinta hover:bg-loza'
            }`}
          >
            {t(`tab_${k}`)}
          </button>
        ))}
      </div>

      {tab === 'inbox' ? (
        listQ.isLoading ? (
          <p className="mt-6 text-aco">{t('loading')}</p>
        ) : items.length === 0 ? (
          <Folha className="mt-6 p-8 text-center text-sm text-aco">{t('empty')}</Folha>
        ) : (
          <ul className="mt-6 space-y-2">
            {items.map((n) => (
              <li key={n.id}>
                <button
                  onClick={() => openNotification(n)}
                  className={`block w-full text-left ${n.link ? 'cursor-pointer' : 'cursor-default'}`}
                >
                  <Folha className={`p-4 ${n.readAt ? '' : 'border-l-4 border-tinta'}`}>
                    <div className="flex items-center justify-between gap-3">
                      <span className={`text-sm ${n.readAt ? 'text-aco' : 'font-medium text-tinta'}`}>
                        {eventLabel(n.type)}
                      </span>
                      <span className="shrink-0 font-mono text-[11px] text-aco">{dt(n.createdAt)}</span>
                    </div>
                    {n.link ? <p className="mt-1 text-xs text-aco">{t('openResource')}</p> : null}
                  </Folha>
                </button>
              </li>
            ))}
          </ul>
        )
      ) : (
        <div className="mt-6 space-y-5">
          <Folha className="p-4">
            <h2 className="font-display text-sm font-bold uppercase tracking-wide text-tinta">
              {t('pushTitle')}
            </h2>
            <p className="mt-1 text-sm text-aco">{t('pushHint')}</p>
            <button
              onClick={onEnablePush}
              className="mt-3 rounded-folha bg-tinta px-4 py-2 text-sm font-medium text-loza hover:opacity-90"
            >
              {t('pushEnable')}
            </button>
            {pushMsg ? <p className="mt-2 text-sm text-aco">{pushMsg}</p> : null}
          </Folha>

          <Folha className="p-4">
            <h2 className="font-display text-sm font-bold uppercase tracking-wide text-tinta">
              {t('prefsTitle')}
            </h2>
            <p className="mt-1 text-sm text-aco">{t('prefsHint')}</p>
            <table className="mt-3 w-full text-sm">
              <thead className="font-mono text-xs uppercase tracking-wide text-aco">
                <tr>
                  <th className="py-2 text-left">{t('event')}</th>
                  <th className="py-2 text-center">Push</th>
                  <th className="py-2 text-center">{t('email')}</th>
                </tr>
              </thead>
              <tbody>
                {prefsQ.data?.data.map((p) => (
                  <tr key={p.eventType} className="border-t border-aco/10">
                    <td className="py-2 text-tinta">{eventLabel(p.eventType)}</td>
                    <td className="py-2 text-center">
                      <input
                        type="checkbox"
                        checked={p.push}
                        onChange={(e) => setPref.mutate({ ...p, push: e.target.checked })}
                        className="h-5 w-5 accent-tinta"
                      />
                    </td>
                    <td className="py-2 text-center">
                      <input
                        type="checkbox"
                        checked={p.email}
                        onChange={(e) => setPref.mutate({ ...p, email: e.target.checked })}
                        className="h-5 w-5 accent-tinta"
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Folha>
        </div>
      )}
    </main>
  );
}
