'use client';

import { appLocale } from '@/lib/locale';
import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useQuery } from '@tanstack/react-query';
import type { ItemType, SyncMutationKind } from '@opsck/shared';
import { Carimbo, Folha, PillStatus } from '@opsck/ui';
import { apiFetch } from '@/lib/api';
import { useRequireAuth } from '@/lib/use-require-auth';
import { getQueue, makeSend, pendingCount } from '@/lib/sync/client';
import { getUploadQueue } from '@/lib/photo-store';
import { flushUploads } from '@/lib/uploader';
import { ExecutionItem, type AnswerState, type AnswerValue, type ExecItem } from '@/components/execution-item';
import type { ServerPhoto } from '@/components/photo-capture-control';
import { SignaturePad, type SignaturePadHandle } from '@/components/signature-pad';

interface DetailAnswer {
  value: unknown;
  result: 'pass' | 'fail' | 'na';
  note: string | null;
  photos: ServerPhoto[];
}
interface DetailItem {
  id: string;
  position: number;
  type: ItemType;
  label: string;
  critical: boolean;
  config: Record<string, unknown>;
  answer: DetailAnswer | null;
}
interface Detail {
  id: string;
  status: string;
  occurrenceLabel: string | null;
  template: string;
  windowClosesAt: string;
  startedAt: string | null;
  completedAt: string | null;
  completedBy: { id: string; name: string } | null;
  assignedUser: { id: string; name: string } | null;
  items: DetailItem[];
}
interface Me {
  user: { id: string; name: string };
}

const hhmm = (iso: string) =>
  new Intl.DateTimeFormat(appLocale(), { hour: '2-digit', minute: '2-digit' }).format(new Date(iso));

const DONE = new Set(['completed', 'completed_late']);

function isAnswered(type: ItemType, value: AnswerValue): boolean {
  switch (type) {
    case 'yes_no':
      return typeof value === 'boolean' || value === null; // null = N/A
    case 'choice':
      return Array.isArray(value) && value.length > 0 || value === null;
    case 'number':
      return (typeof value === 'number' && !Number.isNaN(value)) || value === null;
    case 'text':
      return typeof value === 'string' && value.trim() !== '';
    case 'photo':
      return true; // não bloqueia conclusão (câmera = S04.2)
  }
}

export default function ExecutionPage() {
  const t = useTranslations('exec');
  const params = useParams<{ id: string }>();
  const id = params.id;
  const { token, ready } = useRequireAuth();
  const enabled = ready && !!token;

  const meQ = useQuery({ queryKey: ['me'], enabled, queryFn: () => apiFetch<Me>('/auth/me', { token }) });
  const detailQ = useQuery({
    queryKey: ['execution', id],
    enabled,
    queryFn: () => apiFetch<Detail>(`/executions/${id}`, { token }),
  });

  const EMPTY: AnswerState = { value: null, result: null, note: '', saving: false, saved: false, error: false };
  const [answers, setAnswers] = useState<Record<string, AnswerState>>({});
  const answersRef = useRef(answers);
  answersRef.current = answers;
  const [completing, setCompleting] = useState(false);
  const [completeError, setCompleteError] = useState(false);
  const [completeExpired, setCompleteExpired] = useState(false);
  const [claiming, setClaiming] = useState(false);
  const [signing, setSigning] = useState(false);
  const [hasInk, setHasInk] = useState(false);
  const padRef = useRef<SignaturePadHandle>(null);
  // Estado de sync offline (S04.2): `offline` = último flush falhou/sem rede;
  // `pending` = mutações no IndexedDB ainda não confirmadas pelo servidor.
  const [offline, setOffline] = useState(false);
  const [pending, setPending] = useState(0);
  const [syncing, setSyncing] = useState(false);

  // Pendências = mutações na fila + binárias (fotos/assinatura) ainda não enviadas.
  async function refreshPending() {
    const mutations = await pendingCount();
    const uploads = (await getUploadQueue().pending()).length;
    setPending(mutations + uploads);
  }

  // Enfileira uma mutação (offline-first): grava no IndexedDB e tenta sincronizar.
  async function enqueue(kind: SyncMutationKind, payload: Record<string, unknown>) {
    await getQueue().enqueue({
      client_uuid: crypto.randomUUID(),
      kind,
      payload,
      device_time: new Date().toISOString(),
    });
    await refreshPending();
  }

  // Envia binárias + lote de mutações e concilia (refetch traz o estado do servidor).
  async function doSync() {
    if (!token) return;
    setSyncing(true);
    try {
      // 1) Sobe fotos/assinatura pendentes e enfileira as mutações que as anexam.
      const { uploaded } = await flushUploads(token);
      // 2) Despacha o lote de mutações (respostas, conclusão, foto, assinatura).
      const { accepted } = await getQueue().flush(makeSend(token));
      setOffline(false);
      if (accepted > 0 || uploaded > 0) await detailQ.refetch();
    } catch {
      setOffline(true); // sem rede / servidor fora: tudo fica salvo p/ retry
    } finally {
      setSyncing(false);
      await refreshPending();
    }
  }
  const doSyncRef = useRef(doSync);
  doSyncRef.current = doSync;

  // Dreno na montagem + ao reconectar + retry periódico enquanto houver pendência.
  useEffect(() => {
    void doSyncRef.current();
    const onOnline = () => void doSyncRef.current();
    window.addEventListener('online', onOnline);
    const iv = setInterval(() => {
      if (navigator.onLine) void doSyncRef.current();
    }, 5000);
    return () => {
      window.removeEventListener('online', onOnline);
      clearInterval(iv);
    };
  }, []);

  // Hidrata o estado local com as respostas já dadas (retomar execução).
  const detail = detailQ.data;
  useEffect(() => {
    if (!detail) return;
    const seed: Record<string, AnswerState> = {};
    for (const it of detail.items) {
      if (it.answer) {
        seed[it.id] = {
          value: it.answer.value as AnswerValue,
          result: it.answer.result,
          note: it.answer.note ?? '',
          saving: false,
          saved: true,
          error: false,
        };
      }
    }
    setAnswers(seed);
  }, [detail]);

  const meId = meQ.data?.user.id;
  const mine = detail?.assignedUser?.id != null && detail.assignedUser.id === meId;
  const readOnly = detail ? DONE.has(detail.status) || detail.status === 'missed' || !mine : true;

  const nonPhoto = useMemo(() => detail?.items.filter((i) => i.type !== 'photo') ?? [], [detail]);
  const answeredCount = nonPhoto.filter((i) => {
    const st = answers[i.id];
    return st && !st.error && isAnswered(i.type, st.value);
  }).length;
  const total = nonPhoto.length;
  const allAnswered = total > 0 && answeredCount === total;

  async function persist(itemId: string, type: ItemType, valueOverride?: AnswerValue) {
    const st = answersRef.current[itemId];
    const value = valueOverride !== undefined ? valueOverride : st?.value ?? null;
    if (!isAnswered(type, value)) return; // não grava resposta vazia
    const note = st?.note?.trim() ? st.note.trim() : null;
    // Otimista: "salvo no aparelho" na hora (RN-E07); o ✓ do servidor vem no refetch.
    setAnswers((p) => ({
      ...p,
      [itemId]: { ...(p[itemId] ?? EMPTY), value, saved: true, saving: false, error: false },
    }));
    await enqueue('execution.answer', { execution_id: id, item_id: itemId, value, note });
    void doSyncRef.current();
  }

  function onAnswer(item: ExecItem, value: AnswerValue) {
    setAnswers((p) => ({
      ...p,
      [item.id]: {
        value,
        note: p[item.id]?.note ?? '',
        result: p[item.id]?.result ?? null,
        saving: false,
        saved: false,
        error: false,
      },
    }));
    void persist(item.id, item.type, value);
  }
  function onNote(item: ExecItem, note: string) {
    setAnswers((p) => ({
      ...p,
      [item.id]: {
        value: p[item.id]?.value ?? null,
        result: p[item.id]?.result ?? null,
        saving: p[item.id]?.saving ?? false,
        saved: p[item.id]?.saved ?? false,
        error: p[item.id]?.error ?? false,
        note,
      },
    }));
  }

  async function claim() {
    setClaiming(true);
    await enqueue('execution.claim', { execution_id: id });
    await doSyncRef.current();
    setClaiming(false);
  }

  // RN-E04: conclusão exige assinatura do executor (traço no canvas). O traço vai
  // para a fila de binárias (igual às fotos) e sobe por retry — online ou offline.
  // A conclusão entra com um marcador e a mutação execution.sign troca pela chave
  // real quando a assinatura sobe. A ordem (seq) garante respostas antes da conclusão.
  async function complete(sigBase64: string | null) {
    setCompleting(true);
    setCompleteError(false);
    setCompleteExpired(false);
    const signatureKey = `sig:${meId ?? 'op'}:${Date.now()}`;
    if (sigBase64) {
      await getUploadQueue().add({
        mutationUuid: crypto.randomUUID(),
        kind: 'signature',
        executionId: id,
        base64: sigBase64,
        contentType: 'image/png',
        width: 0,
        height: 0,
        bytes: Math.floor((sigBase64.length * 3) / 4),
      });
    }
    // UUID próprio para ler o veredito do servidor desta conclusão (cenário 4).
    const completeUuid = crypto.randomUUID();
    await getQueue().enqueue({
      client_uuid: completeUuid,
      kind: 'execution.complete',
      payload: { execution_id: id, signature_key: signatureKey },
      device_time: new Date().toISOString(),
    });
    await refreshPending();
    try {
      await flushUploads(token); // sobe a assinatura e enfileira execution.sign
      await getQueue().flush(makeSend(token));
      setOffline(false);
      const outcome = await getQueue().statusOf(completeUuid);
      if (outcome?.status === 'rejected') {
        // Janela expirou com trabalho fora dela (RN-E06): não adianta retentar.
        if (outcome.code === 'window_expired') setCompleteExpired(true);
        else setCompleteError(true);
      }
      await detailQ.refetch();
    } catch {
      setOffline(true); // sem rede: concluirá ao reconectar (retry automático)
    } finally {
      setCompleting(false);
      setSigning(false);
      await refreshPending();
    }
  }

  if (!ready) return <p className="p-8 text-aco">{t('loading')}</p>;
  if (!token) return null;

  return (
    <main className="mx-auto max-w-md px-4 py-8">
      <Link href="/fila" className="text-xs text-aco hover:underline">
        {t('back')}
      </Link>

      {detailQ.isLoading ? (
        <p className="mt-6 text-aco">{t('loading')}</p>
      ) : detailQ.isError || !detail ? (
        <p className="mt-6 text-reprova">{t('loadError')}</p>
      ) : (
        <>
          <header className="mt-2">
            {detail.occurrenceLabel ? (
              <p className="font-display text-xs font-bold uppercase tracking-wider text-aco">
                {detail.occurrenceLabel}
              </p>
            ) : null}
            <h1 className="mt-0.5 font-display text-2xl font-black uppercase tracking-tight text-tinta">
              {detail.template}
            </h1>
            <p className="mt-1 font-mono text-xs text-aco">
              {t('until', { time: hhmm(detail.windowClosesAt) })}
            </p>
          </header>

          {DONE.has(detail.status) ? (
            <Folha className="mt-5 flex flex-col items-center gap-4 p-6 text-center">
              <Carimbo
                title={t('doneTitle')}
                time={detail.completedAt ? hhmm(detail.completedAt) : ''}
                who={detail.completedBy?.name ?? ''}
                summary={t('doneSummary', { done: answeredCount, total })}
                tone={detail.status === 'completed_late' ? 'parcial' : 'conforme'}
              />
              <p className="text-sm text-aco">{t('readonly')}</p>
            </Folha>
          ) : detail.status === 'missed' ? (
            <Folha className="mt-5 p-6 text-center text-sm text-reprova">{t('missed')}</Folha>
          ) : !mine ? (
            detail.assignedUser ? (
              <Folha className="mt-5 p-6 text-center text-sm text-aco">
                {t('takenBy', { name: detail.assignedUser.name })}
              </Folha>
            ) : (
              <button
                onClick={claim}
                disabled={claiming}
                className="mt-5 min-h-[48px] w-full rounded-folha bg-conforme px-4 text-lg font-medium text-loza hover:opacity-90 disabled:opacity-60"
              >
                {claiming ? t('saving') : t('assumeToStart')}
              </button>
            )
          ) : null}

          {mine && !DONE.has(detail.status) && detail.status !== 'missed' ? (
            <>
              <div className="sticky top-0 z-10 mt-5 bg-azulejo/95 py-2 backdrop-blur">
                <div className="flex items-center justify-between text-sm">
                  <span className="font-medium text-tinta">
                    {t('progress', { done: answeredCount, total })}
                  </span>
                  {offline ? (
                    <PillStatus tone="janela">● {t('offline')}</PillStatus>
                  ) : pending > 0 || syncing ? (
                    <PillStatus tone="neutro">◷ {t('syncPending')}</PillStatus>
                  ) : allAnswered ? (
                    <PillStatus tone="conforme">✓ {t('ready')}</PillStatus>
                  ) : (
                    <PillStatus tone="conforme">✓ {t('allSaved')}</PillStatus>
                  )}
                </div>
                {offline ? (
                  <p className="mt-1 text-xs text-janela">{t('savedOnDevice')}</p>
                ) : null}
                <div className="mt-1.5 h-2 overflow-hidden rounded-pill bg-aco/15">
                  <div
                    className="h-full rounded-pill bg-conforme transition-all"
                    style={{ width: `${total ? (answeredCount / total) * 100 : 0}%` }}
                  />
                </div>
              </div>

              <ul className="mt-4 space-y-3">
                {detail.items.map((it, i) => (
                  <ExecutionItem
                    key={it.id}
                    index={i + 1}
                    item={it}
                    state={answers[it.id]}
                    disabled={readOnly}
                    onAnswer={(v) => onAnswer(it, v)}
                    onNote={(n) => onNote(it, n)}
                    executionId={id}
                    serverPhotos={it.answer?.photos ?? []}
                    onPhotoCaptured={() => {
                      void refreshPending();
                      void doSyncRef.current();
                    }}
                  />
                ))}
              </ul>

              {completeError ? (
                <p className="mt-4 text-sm text-reprova">{t('completeError')}</p>
              ) : null}
              {completeExpired ? (
                <p className="mt-4 rounded-folha bg-reprova/10 p-3 text-sm text-reprova">
                  {t('completeExpired')}
                </p>
              ) : null}

              {signing ? (
                <div className="mt-4">
                  <p className="mb-2 text-sm font-medium text-tinta">{t('signHere')}</p>
                  <SignaturePad ref={padRef} onInk={setHasInk} />
                  <div className="mt-3 flex items-center gap-2">
                    <button
                      onClick={() => {
                        padRef.current?.clear();
                      }}
                      className="rounded-folha border border-aco/30 px-3 py-2 text-sm text-tinta hover:bg-loza"
                    >
                      {t('signClear')}
                    </button>
                    <button
                      onClick={() => {
                        setSigning(false);
                        setHasInk(false);
                      }}
                      className="rounded-folha border border-aco/30 px-3 py-2 text-sm text-tinta hover:bg-loza"
                    >
                      {t('signCancel')}
                    </button>
                    <button
                      onClick={() => complete(padRef.current?.toBase64() ?? null)}
                      disabled={!hasInk || completing}
                      className="ml-auto min-h-[48px] flex-1 rounded-folha bg-tinta px-4 font-bold uppercase tracking-wide text-loza hover:opacity-90 disabled:opacity-40"
                    >
                      {completing ? t('completing') : t('signAndComplete')}
                    </button>
                  </div>
                  {offline ? (
                    <p className="mt-2 text-center text-xs text-janela">{t('completeOffline')}</p>
                  ) : null}
                </div>
              ) : (
                <>
                  <button
                    onClick={() => setSigning(true)}
                    disabled={!allAnswered || completing}
                    className="mt-4 min-h-[52px] w-full rounded-folha bg-tinta px-4 text-lg font-bold uppercase tracking-wide text-loza hover:opacity-90 disabled:opacity-40"
                  >
                    {t('complete')}
                  </button>
                  {!allAnswered ? (
                    <p className="mt-2 text-center text-xs text-aco">{t('completeHint')}</p>
                  ) : null}
                </>
              )}
            </>
          ) : null}

          {/* Registro concluído lido por Gestor (base do S06.2 detalhe imutável). */}
          {DONE.has(detail.status) ? (
            <ul className="mt-4 space-y-3">
              {detail.items.map((it, i) => (
                <ExecutionItem
                  key={it.id}
                  index={i + 1}
                  item={it}
                  state={answers[it.id]}
                  disabled
                  onAnswer={() => {}}
                  onNote={() => {}}
                  executionId={id}
                  serverPhotos={it.answer?.photos ?? []}
                />
              ))}
            </ul>
          ) : null}
        </>
      )}
    </main>
  );
}
