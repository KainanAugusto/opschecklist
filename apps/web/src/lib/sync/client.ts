import type { SyncBatchResponse, SyncMutation } from '@opsck/shared';
import { apiFetch } from '@/lib/api';
import { SyncQueue, type SendFn } from './queue';

/**
 * Fila de sync compartilhada (offline-first, S04.2). Uma instância por aba —
 * o IndexedDB por trás é o mesmo, então sobrevive a reload/fechar o navegador
 * (RN-E07). As mutações de execução (responder, concluir) passam por aqui.
 */
let singleton: SyncQueue | null = null;

export function getQueue(): SyncQueue {
  if (typeof window === 'undefined') throw new Error('SyncQueue só existe no cliente');
  if (!singleton) singleton = new SyncQueue();
  return singleton;
}

/** Constrói o envio autenticado do lote para POST /v1/sync/mutations. */
export function makeSend(token: string | null): SendFn {
  return (batch: SyncMutation[]) =>
    apiFetch<SyncBatchResponse>('/sync/mutations', {
      method: 'POST',
      token,
      body: { mutations: batch },
    });
}

export async function pendingCount(): Promise<number> {
  return (await getQueue().pending()).length;
}
