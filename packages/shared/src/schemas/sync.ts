import { z } from 'zod';
import { AnswerResult, SyncMutationKind, SyncMutationStatus } from '../enums';

/**
 * Contrato do lote de sync (doc 06 §3). Mantemos as chaves em snake_case
 * exatamente como o contrato de fio documentado, para não haver drift entre
 * cliente offline e servidor.
 */

export const isoDateTime = z.string().datetime({ offset: true });

export const claimPayload = z.object({ execution_id: z.string().uuid() });
export const releasePayload = z.object({ execution_id: z.string().uuid() });

export const answerPayload = z.object({
  execution_id: z.string().uuid(),
  item_id: z.string().uuid(),
  value: z.unknown(), // validado contra o tipo do item no servidor
  result: AnswerResult.optional(),
  note: z.string().nullable().optional(),
});

export const completePayload = z.object({
  execution_id: z.string().uuid(),
  signature_key: z.string().min(1), // RN-E04
});

export const signPayload = z.object({
  execution_id: z.string().uuid(),
  signature_key: z.string().min(1),
});

/**
 * Registro de uma foto já enviada ao storage (RN-E09). A binária NUNCA viaja no
 * lote de sync — sobe por POST /uploads (retry exponencial no cliente) e só a
 * chave opaca + metadados entram aqui. Idempotente por client_uuid: o mesmo blob
 * reenviado devolve a Photo original (cenário 5, doc 05 §6).
 */
export const photoPayload = z.object({
  execution_id: z.string().uuid(),
  item_id: z.string().uuid(),
  s3_key: z.string().min(1),
  content_hash: z.string().min(1),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  bytes: z.number().int().positive(),
});

export const syncMutation = z.object({
  client_uuid: z.string().uuid(), // chave de idempotência (doc 05 §6)
  kind: SyncMutationKind,
  payload: z.record(z.string(), z.unknown()), // refinado por kind com payloadSchemaForKind
  device_time: isoDateTime,
});
export type SyncMutation = z.infer<typeof syncMutation>;

export const syncBatchRequest = z.object({
  mutations: z.array(syncMutation).min(1).max(200),
});
export type SyncBatchRequest = z.infer<typeof syncBatchRequest>;

export const syncMutationResult = z.object({
  client_uuid: z.string().uuid(),
  status: SyncMutationStatus,
  code: z.string().optional(),
  entity: z.unknown().optional(),
});

export const syncBatchResponse = z.object({
  results: z.array(syncMutationResult),
});
export type SyncBatchResponse = z.infer<typeof syncBatchResponse>;

/** Schema do payload correto para cada tipo de mutação (doc 06 §3). */
export function payloadSchemaForKind(kind: z.infer<typeof SyncMutationKind>) {
  switch (kind) {
    case 'execution.claim':
      return claimPayload;
    case 'execution.release':
      return releasePayload;
    case 'execution.answer':
      return answerPayload;
    case 'execution.complete':
      return completePayload;
    case 'execution.sign':
      return signPayload;
    case 'execution.photo':
      return photoPayload;
  }
}
