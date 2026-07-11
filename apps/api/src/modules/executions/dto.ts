import { z } from 'zod';

/** Início de execução avulsa (RN-D07): template + unidade onde ele está publicado. */
export const adhocExecutionSchema = z.object({
  templateId: z.string().uuid(),
  unitId: z.string().uuid(),
  sectorId: z.string().uuid().nullable().optional(),
});
export type AdhocExecutionDto = z.infer<typeof adhocExecutionSchema>;
