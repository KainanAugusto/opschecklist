import { z } from 'zod';

/** Início de execução avulsa (RN-D07): template + unidade onde ele está publicado. */
export const adhocExecutionSchema = z.object({
  templateId: z.string().uuid(),
  unitId: z.string().uuid(),
  sectorId: z.string().uuid().nullable().optional(),
});
export type AdhocExecutionDto = z.infer<typeof adhocExecutionSchema>;

/** Anotação de retificação (RN-E05) — só o texto; autor e data vêm do servidor. */
export const rectificationSchema = z.object({
  note: z.string().trim().min(1).max(2000),
});
export type RectificationDto = z.infer<typeof rectificationSchema>;
