import { z } from 'zod';

function isValidTimeZone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

/** PATCH /v1/units/:id — renomear e/ou trocar o fuso (RN-B03). */
export const updateUnitSchema = z
  .object({
    name: z.string().trim().min(1).max(120).optional(),
    timezone: z
      .string()
      .refine(isValidTimeZone, 'fuso horário inválido (use IANA, ex.: America/Sao_Paulo)')
      .optional(),
    active: z.boolean().optional(),
  })
  .refine((v) => Object.keys(v).length > 0, 'nada para atualizar');
export type UpdateUnitDto = z.infer<typeof updateUnitSchema>;

/** POST /v1/units/:id/sectors — novo setor (RN-B02). */
export const createSectorSchema = z.object({
  name: z.string().trim().min(1).max(80),
});
export type CreateSectorDto = z.infer<typeof createSectorSchema>;
