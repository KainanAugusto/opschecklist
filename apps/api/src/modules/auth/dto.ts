import { z } from 'zod';

function isValidTimeZone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

/** Checklist vindo do gerador público, importado na criação da conta (RN-K02). */
const importChecklistSchema = z.object({
  title: z.string().trim().min(1).max(200),
  items: z
    .array(
      z.object({
        label: z.string().trim().min(1).max(200),
        type: z.enum(['yes_no', 'choice', 'number', 'text', 'photo']),
        critical: z.boolean().optional(),
      }),
    )
    .min(1)
    .max(50),
});

/** S01.1 — fluxo único conta→organização→1ª unidade (RN-B03: fuso obrigatório). */
export const registerSchema = z.object({
  name: z.string().trim().min(1).max(120),
  email: z.string().email().toLowerCase(),
  password: z.string().min(8).max(200),
  organizationName: z.string().trim().min(1).max(120),
  unitName: z.string().trim().min(1).max(120),
  timezone: z
    .string()
    .refine(isValidTimeZone, 'fuso horário inválido (use IANA, ex.: America/Sao_Paulo)'),
  locale: z.enum(['pt-BR', 'en']).default('pt-BR'),
  // Continuidade do funil (RN-K02): a conta nasce com este checklist importado.
  importChecklist: importChecklistSchema.optional(),
});
export type RegisterDto = z.infer<typeof registerSchema>;

export const loginSchema = z.object({
  email: z.string().email().toLowerCase(),
  password: z.string().min(1),
});
export type LoginDto = z.infer<typeof loginSchema>;
