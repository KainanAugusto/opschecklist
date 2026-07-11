'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useQuery } from '@tanstack/react-query';
import type { ItemType } from '@opsck/shared';
import { Carimbo, Folha, PillStatus } from '@opsck/ui';
import { apiFetch } from '@/lib/api';
import { useRequireAuth } from '@/lib/use-require-auth';
import { runSyncMutation } from '@/lib/sync/mutate';
import { ExecutionItem, type AnswerState, type AnswerValue, type ExecItem } from '@/components/execution-item';

interface DetailAnswer {
  value: unknown;
  result: 'pass' | 'fail' | 'na';
  note: string | null;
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
  new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit' }).format(new Date(iso));

const DONE = new Set(['completed', 'completed_late']);

function isAnswered(type: ItemType, value: AnswerValue): boolean {
  switch (type) {
    case 'yes_no':
      return typeof value === 'boolean';
    case 'choice':
      return Array.isArray(value) && value.length > 0;
    case 'number':
      return typeof value === 'number' && !Number.isNaN(value);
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
  const [claiming, setClaiming] = useState(false);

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
    setAnswers((p) => ({
      ...p,
      [itemId]: { ...(p[itemId] ?? EMPTY), value, saving: true, error: false },
    }));
    try {
      const out = await runSyncMutation(
        'execution.answer',
        { execution_id: id, item_id: itemId, value, note },
        token,
      );
      const result = (out.entity as { result?: 'pass' | 'fail' | 'na' } | undefined)?.result ?? null;
      setAnswers((p) => ({
        ...p,
        [itemId]: {
          ...(p[itemId] ?? EMPTY),
          value,
          result,
          saving: false,
          saved: out.status !== 'rejected',
          error: out.status === 'rejected',
        },
      }));
    } catch {
      setAnswers((p) => ({ ...p, [itemId]: { ...(p[itemId] ?? EMPTY), saving: false, error: true } }));
    }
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
    await runSyncMutation('execution.claim', { execution_id: id }, token);
    await detailQ.refetch();
    setClaiming(false);
  }

  async function complete() {
    setCompleting(true);
    setCompleteError(false);
    // RN-E04: conclusão exige assinatura do executor. A assinatura por traço no
    // canvas + upload chega junto com fotos (S04.2); aqui a confirmação do
    // executor autenticado é a assinatura, registrada com data/hora no servidor.
    const out = await runSyncMutation(
      'execution.complete',
      { execution_id: id, signature_key: `sig:${meId ?? 'op'}:${Date.now()}` },
      token,
    );
    if (out.status === 'rejected') {
      setCompleteError(true);
      setCompleting(false);
      return;
    }
    await detailQ.refetch();
    setCompleting(false);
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
                  {allAnswered ? <PillStatus tone="conforme">✓ {t('ready')}</PillStatus> : null}
                </div>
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
                  />
                ))}
              </ul>

              {completeError ? (
                <p className="mt-4 text-sm text-reprova">{t('completeError')}</p>
              ) : null}
              <button
                onClick={complete}
                disabled={!allAnswered || completing}
                className="mt-4 min-h-[52px] w-full rounded-folha bg-tinta px-4 text-lg font-bold uppercase tracking-wide text-loza hover:opacity-90 disabled:opacity-40"
              >
                {completing ? t('completing') : t('complete')}
              </button>
              {!allAnswered ? (
                <p className="mt-2 text-center text-xs text-aco">{t('completeHint')}</p>
              ) : null}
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
                />
              ))}
            </ul>
          ) : null}
        </>
      )}
    </main>
  );
}
