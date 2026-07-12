import { z } from 'zod';

/** RN-G04 — Gestor atribui responsável e prazo a uma NC. */
export const assignIssueSchema = z.object({
  assignedTo: z.string().uuid(),
  dueAt: z.string().datetime({ offset: true }),
});
export type AssignIssueDto = z.infer<typeof assignIssueSchema>;

/** RN-G05 — resolver exige descrição da ação; foto conforme política da organização. */
export const resolveIssueSchema = z.object({
  note: z.string().trim().min(1).max(2000),
  photoS3Keys: z.array(z.string().min(1)).max(10).default([]),
});
export type ResolveIssueDto = z.infer<typeof resolveIssueSchema>;

/** RN-G03 — cancelar exige justificativa. */
export const cancelIssueSchema = z.object({
  reason: z.string().trim().min(1).max(500),
});
export type CancelIssueDto = z.infer<typeof cancelIssueSchema>;

/** Abertura manual de NC (RN-G01 — item não-crítico, ou avulsa pelo Gestor). */
export const openIssueSchema = z.object({
  unitId: z.string().uuid(),
  executionId: z.string().uuid().optional(),
  answerId: z.string().uuid().optional(),
  severity: z.enum(['critical', 'normal']).default('normal'),
  title: z.string().trim().min(1).max(200),
  description: z.string().trim().max(2000).optional(),
});
export type OpenIssueDto = z.infer<typeof openIssueSchema>;
