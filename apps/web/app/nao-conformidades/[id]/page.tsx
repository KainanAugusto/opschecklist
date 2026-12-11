'use client';

import { appLocale } from '@/lib/locale';
import { useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Folha, PillStatus, type PillTone } from '@opsck/ui';
import { ApiError, apiFetch, fileUrl } from '@/lib/api';
import { useRequireAuth } from '@/lib/use-require-auth';
import { compressImage, imageToBase64 } from '@/lib/image-compression';
import { SelectField, TextField } from '@/components/form';

interface Me {
  user: { id: string; name: string };
  role: 'admin' | 'manager' | 'operator';
}
interface Named {
  id: string;
  name: string;
}
interface IssueEvent {
  id: string;
  type: string;
  note: string | null;
  photoS3Keys: string[];
  createdAt: string;
  actorUser: { name: string };
}
interface IssueDetail {
  id: string;
  severity: 'critical' | 'normal';
  status: 'open' | 'in_progress' | 'resolved' | 'verified' | 'cancelled';
  title: string;
  description: string | null;
  dueAt: string | null;
  cancelReason: string | null;
  unit: Named;
  assignedUser: Named | null;
  resolvedByUser: Named | null;
  execution: { id: string } | null;
  answer: { note: string | null; templateItem: { label: string }; photos: { id: string; s3Key: string }[] } | null;
  events: IssueEvent[];
}

const OPEN = new Set(['open', 'in_progress']);
const statusTone: Record<IssueDetail['status'], PillTone> = {
  open: 'reprova',
  in_progress: 'janela',
  resolved: 'conforme',
  verified: 'conforme',
  cancelled: 'neutro',
};
const dt = (iso: string) =>
  new Intl.DateTimeFormat(appLocale(), { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }).format(
    new Date(iso),
  );

export default function IssueDetailPage() {
  const t = useTranslations('issues');
  const id = useParams<{ id: string }>().id;
  const { token, ready } = useRequireAuth();
  const qc = useQueryClient();
  const enabled = ready && !!token;

  const meQ = useQuery({ queryKey: ['me'], enabled, queryFn: () => apiFetch<Me>('/auth/me', { token }) });
  const q = useQuery({
    queryKey: ['issue', id],
    enabled,
    queryFn: () => apiFetch<IssueDetail>(`/issues/${id}`, { token }),
  });
  const usersQ = useQuery({
    queryKey: ['users'],
    enabled: enabled && meQ.data?.role !== 'operator',
    queryFn: () => apiFetch<{ data: Named[] }>('/users', { token }),
  });

  const [assignee, setAssignee] = useState('');
  const [dueAt, setDueAt] = useState('');
  const [resolveNote, setResolveNote] = useState('');
  const [photoKey, setPhotoKey] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [cancelReason, setCancelReason] = useState('');
  const [err, setErr] = useState<string | null>(null);

  const invalidate = () => {
    void qc.invalidateQueries({ queryKey: ['issue', id] });
    void qc.invalidateQueries({ queryKey: ['issues'] });
  };
  const onErr = (e: unknown) =>
    setErr(e instanceof ApiError ? (e.problem.title ?? t('actionError')) : t('actionError'));

  const assign = useMutation({
    mutationFn: () =>
      apiFetch(`/issues/${id}/assign`, {
        method: 'PATCH',
        token,
        body: { assignedTo: assignee, dueAt: new Date(dueAt).toISOString() },
      }),
    onSuccess: () => {
      setErr(null);
      invalidate();
    },
    onError: onErr,
  });
  const resolve = useMutation({
    mutationFn: () =>
      apiFetch(`/issues/${id}/resolve`, {
        method: 'PATCH',
        token,
        body: { note: resolveNote, photoS3Keys: photoKey ? [photoKey] : [] },
      }),
    onSuccess: () => {
      setErr(null);
      setResolveNote('');
      setPhotoKey(null);
      invalidate();
    },
    onError: onErr,
  });
  const verify = useMutation({
    mutationFn: () => apiFetch(`/issues/${id}/verify`, { method: 'PATCH', token }),
    onSuccess: () => {
      setErr(null);
      invalidate();
    },
    onError: onErr,
  });
  const cancel = useMutation({
    mutationFn: () =>
      apiFetch(`/issues/${id}/cancel`, { method: 'PATCH', token, body: { reason: cancelReason } }),
    onSuccess: () => {
      setErr(null);
      setCancelReason('');
      invalidate();
    },
    onError: onErr,
  });

  async function uploadPhoto(file: File) {
    setUploading(true);
    setErr(null);
    try {
      const compressed = await compressImage(file);
      const data = await imageToBase64(compressed);
      const up = await apiFetch<{ key: string }>('/uploads', {
        method: 'POST',
        token,
        body: { kind: 'photo', contentType: compressed.contentType, data },
      });
      setPhotoKey(up.key);
    } catch {
      setErr(t('photoUploadError'));
    } finally {
      setUploading(false);
    }
  }

  if (!ready) return <p className="p-8 text-aco">{t('loading')}</p>;
  if (!token) return null;

  const d = q.data;
  const me = meQ.data;
  const isManager = me?.role === 'admin' || me?.role === 'manager';
  const canResolve = d && OPEN.has(d.status) && (isManager || d.assignedUser?.id === me?.user.id);

  return (
    <main className="mx-auto max-w-2xl px-6 py-10">
      <Link href="/nao-conformidades" className="text-xs text-aco hover:underline">
        {t('backList')}
      </Link>

      {q.isLoading ? (
        <p className="mt-6 text-aco">{t('loading')}</p>
      ) : q.isError || !d ? (
        <p className="mt-6 text-reprova">{t('loadError')}</p>
      ) : (
        <>
          <header className="mt-2 flex items-start justify-between gap-4">
            <div>
              <h1 className="font-display text-2xl font-black uppercase tracking-tight text-tinta">
                {d.title}
              </h1>
              <p className="mt-1 text-sm text-aco">
                {d.unit.name}
                {d.dueAt ? ` · ${t('due', { date: dt(d.dueAt) })}` : ''}
              </p>
            </div>
            <span className="flex shrink-0 flex-col items-end gap-1">
              <PillStatus tone={d.severity === 'critical' ? 'reprova' : 'neutro'}>
                {t(d.severity === 'critical' ? 'critical' : 'normal')}
              </PillStatus>
              <PillStatus tone={statusTone[d.status]}>{t(`status_${d.status}`)}</PillStatus>
            </span>
          </header>

          {/* Origem: item reprovado + evidências da execução (RN-G02). */}
          {d.answer ? (
            <Folha className="mt-5 p-4">
              <p className="text-xs font-semibold uppercase tracking-wide text-aco">{t('origin')}</p>
              <p className="mt-1 text-tinta">{d.answer.templateItem.label}</p>
              {d.answer.note ? <p className="mt-1 text-sm italic text-aco">“{d.answer.note}”</p> : null}
              {d.answer.photos.length > 0 ? (
                <div className="mt-3 grid grid-cols-3 gap-2">
                  {d.answer.photos.map((p) => (
                    <img
                      key={p.id}
                      src={fileUrl(p.s3Key)}
                      alt={t('evidenceAlt')}
                      className="aspect-square rounded-folha object-cover shadow-folha"
                    />
                  ))}
                </div>
              ) : null}
              {d.execution ? (
                <Link
                  href={`/registros/${d.execution.id}`}
                  className="mt-3 inline-block text-xs text-aco hover:underline"
                >
                  {t('openExecution')}
                </Link>
              ) : null}
            </Folha>
          ) : null}

          {err ? <p className="mt-4 text-sm text-reprova">{err}</p> : null}

          {/* Ações por estado/papel. */}
          {isManager && d.status === 'open' ? (
            <Folha className="mt-5 p-4">
              <h2 className="font-display text-sm font-bold uppercase tracking-wide text-tinta">
                {t('assignTitle')}
              </h2>
              <form
                onSubmit={(e: FormEvent) => {
                  e.preventDefault();
                  if (assignee && dueAt) assign.mutate();
                }}
                className="mt-3 grid gap-3 sm:grid-cols-2"
              >
                <SelectField label={t('assignee')} value={assignee} onChange={(e) => setAssignee(e.target.value)}>
                  <option value="">{t('choose')}</option>
                  {usersQ.data?.data.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name}
                    </option>
                  ))}
                </SelectField>
                <TextField
                  label={t('dueAt')}
                  type="datetime-local"
                  value={dueAt}
                  onChange={(e) => setDueAt(e.target.value)}
                />
                <button
                  type="submit"
                  disabled={!assignee || !dueAt || assign.isPending}
                  className="rounded-folha bg-tinta px-4 py-2 font-medium text-loza hover:opacity-90 disabled:opacity-40 sm:col-span-2"
                >
                  {assign.isPending ? t('saving') : t('assignSubmit')}
                </button>
              </form>
            </Folha>
          ) : null}

          {canResolve ? (
            <Folha className="mt-5 p-4">
              <h2 className="font-display text-sm font-bold uppercase tracking-wide text-tinta">
                {t('resolveTitle')}
              </h2>
              <textarea
                value={resolveNote}
                onChange={(e) => setResolveNote(e.target.value)}
                rows={3}
                placeholder={t('resolvePlaceholder')}
                className="mt-3 w-full rounded-folha border border-aco/30 bg-loza p-3 text-sm text-tinta"
              />
              <div className="mt-2 flex items-center gap-3">
                <label className="cursor-pointer rounded-folha border border-aco/30 px-3 py-2 text-sm text-tinta hover:bg-loza">
                  {uploading ? t('uploading') : photoKey ? t('photoAttached') : t('attachPhoto')}
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => e.target.files?.[0] && uploadPhoto(e.target.files[0])}
                  />
                </label>
                {d.severity === 'critical' ? (
                  <span className="text-xs text-aco">{t('photoRequiredHint')}</span>
                ) : null}
              </div>
              <button
                onClick={() => resolve.mutate()}
                disabled={!resolveNote.trim() || resolve.isPending || uploading}
                className="mt-3 rounded-folha bg-conforme px-4 py-2 font-medium text-loza hover:opacity-90 disabled:opacity-40"
              >
                {resolve.isPending ? t('saving') : t('resolveSubmit')}
              </button>
            </Folha>
          ) : null}

          {isManager && d.status === 'resolved' ? (
            <Folha className="mt-5 flex items-center justify-between gap-3 p-4">
              <p className="text-sm text-tinta">
                {t('verifyHint', { name: d.resolvedByUser?.name ?? '—' })}
              </p>
              <button
                onClick={() => verify.mutate()}
                disabled={verify.isPending}
                className="shrink-0 rounded-folha bg-conforme px-4 py-2 font-medium text-loza hover:opacity-90 disabled:opacity-40"
              >
                {verify.isPending ? t('saving') : t('verifySubmit')}
              </button>
            </Folha>
          ) : null}

          {/* Histórico de eventos (trilha). */}
          <section className="mt-6">
            <h2 className="font-display text-sm font-bold uppercase tracking-wide text-tinta">
              {t('history')}
            </h2>
            <ul className="mt-3 space-y-2">
              {d.events.map((ev) => (
                <li key={ev.id} className="border-l-2 border-aco/20 pl-3">
                  <p className="text-sm text-tinta">
                    {t(`event_${ev.type}`)} · <span className="text-aco">{ev.actorUser.name}</span>
                  </p>
                  {ev.note ? <p className="text-sm italic text-aco">“{ev.note}”</p> : null}
                  <p className="font-mono text-[11px] text-aco">{dt(ev.createdAt)}</p>
                </li>
              ))}
            </ul>
          </section>

          {/* Cancelar (Gestor), disponível enquanto não encerrada. */}
          {isManager && d.status !== 'verified' && d.status !== 'cancelled' ? (
            <details className="mt-6">
              <summary className="cursor-pointer text-xs text-aco hover:underline">{t('cancelTitle')}</summary>
              <div className="mt-2 flex gap-2">
                <input
                  value={cancelReason}
                  onChange={(e) => setCancelReason(e.target.value)}
                  placeholder={t('cancelReason')}
                  className="flex-1 rounded-folha border border-aco/30 bg-loza p-2 text-sm text-tinta"
                />
                <button
                  onClick={() => cancel.mutate()}
                  disabled={!cancelReason.trim() || cancel.isPending}
                  className="rounded-folha border border-reprova/40 px-3 py-2 text-sm text-reprova hover:bg-reprova/10 disabled:opacity-40"
                >
                  {t('cancelSubmit')}
                </button>
              </div>
            </details>
          ) : null}
        </>
      )}
    </main>
  );
}
