import { z } from 'zod';

/**
 * Enums canônicos do domínio. Fonte da verdade dos valores usados em colunas
 * de estado (doc 04) e nas regras de negócio (doc 02). Derivamos os tipos TS
 * dos enums Zod para não duplicar a lista em dois lugares.
 */

/** Papéis por organização (RN-A02). */
export const Role = z.enum(['admin', 'manager', 'operator']);
export type Role = z.infer<typeof Role>;

/** Situação do usuário (doc 04 users.status). */
export const UserStatus = z.enum(['active', 'inactive', 'invited']);
export type UserStatus = z.infer<typeof UserStatus>;

/** Planos (RN-I01). */
export const Plan = z.enum(['free', 'starter', 'pro']);
export type Plan = z.infer<typeof Plan>;

/** Espelho local do ciclo de vida da assinatura Stripe (RN-I0x, doc 04 subscriptions). */
export const SubscriptionStatus = z.enum([
  'trialing',
  'active',
  'past_due',
  'unpaid',
  'canceled',
  'incomplete',
]);
export type SubscriptionStatus = z.infer<typeof SubscriptionStatus>;

/** Tipos de item de checklist (RN-C02). */
export const ItemType = z.enum(['yes_no', 'choice', 'number', 'text', 'photo']);
export type ItemType = z.infer<typeof ItemType>;

/** Resultado de uma resposta para fins de conformidade (RN-E10). */
export const AnswerResult = z.enum(['pass', 'fail', 'na']);
export type AnswerResult = z.infer<typeof AnswerResult>;

/** Origem da resposta (RN-E06). */
export const AnswerOrigin = z.enum(['online', 'offline']);
export type AnswerOrigin = z.infer<typeof AnswerOrigin>;

/**
 * Estados da execução (RN-D05):
 * scheduled(agendada) → available(disponivel) → in_progress(em_andamento)
 *   → completed(concluida) | completed_late(concluida_com_atraso) | missed(perdida)
 * overdue(atrasada) = janela fechou mas ainda dentro da tolerância (executável).
 */
export const ExecutionStatus = z.enum([
  'scheduled',
  'available',
  'in_progress',
  'overdue',
  'completed',
  'completed_late',
  'missed',
]);
export type ExecutionStatus = z.infer<typeof ExecutionStatus>;

/** Gravidade da não-conformidade (RN-G02). */
export const IssueSeverity = z.enum(['critical', 'normal']);
export type IssueSeverity = z.infer<typeof IssueSeverity>;

/** Estados da NC (RN-G03). */
export const IssueStatus = z.enum([
  'open',
  'in_progress',
  'resolved',
  'verified',
  'cancelled',
]);
export type IssueStatus = z.infer<typeof IssueStatus>;

/** Tipo de recorrência de agendamento (RN-D02). */
export const RecurrenceType = z.enum(['daily', 'weekly', 'monthly']);
export type RecurrenceType = z.infer<typeof RecurrenceType>;

/** Tipos de mutação do protocolo de sync offline (doc 06 §3, doc 05 §6). */
export const SyncMutationKind = z.enum([
  'execution.claim',
  'execution.release',
  'execution.answer',
  'execution.complete',
  'execution.sign',
  'execution.photo',
]);
export type SyncMutationKind = z.infer<typeof SyncMutationKind>;

/** Resultado da aplicação de uma mutação no servidor (doc 06 §3). */
export const SyncMutationStatus = z.enum(['applied', 'replayed', 'rejected']);
export type SyncMutationStatus = z.infer<typeof SyncMutationStatus>;
