import { assigneeConfigSchema, recurrenceSchema } from '@opsck/shared';
import { z } from 'zod';

/** Agendamento (RN-D01): template + unidade + recorrência + janela + responsáveis. */
export const createScheduleSchema = z.object({
  templateId: z.string().uuid(),
  unitId: z.string().uuid(),
  sectorId: z.string().uuid().nullish(),
  recurrence: recurrenceSchema,
  toleranceMinutes: z.number().int().min(0).max(1440).default(240),
  assigneeConfig: assigneeConfigSchema,
});
export type CreateScheduleDto = z.infer<typeof createScheduleSchema>;

/** Preview sem salvar (S03.1): calcula ocorrências para uma recorrência hipotética. */
export const previewDryRunSchema = z.object({
  unitId: z.string().uuid(),
  recurrence: recurrenceSchema,
  toleranceMinutes: z.number().int().min(0).max(1440).default(240),
  days: z.number().int().min(1).max(60).default(7),
});
export type PreviewDryRunDto = z.infer<typeof previewDryRunSchema>;

export const updateScheduleSchema = z
  .object({
    recurrence: recurrenceSchema.optional(),
    toleranceMinutes: z.number().int().min(0).max(1440).optional(),
    assigneeConfig: assigneeConfigSchema.optional(),
    active: z.boolean().optional(),
  })
  .refine((v) => Object.keys(v).length > 0, 'nada para atualizar');
export type UpdateScheduleDto = z.infer<typeof updateScheduleSchema>;
