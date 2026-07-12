import { ItemType } from '@opsck/shared';
import { z } from 'zod';

/** Item de checklist do gerador público (RN-K01) — forma mínima, sem config. */
export const publicItemSchema = z.object({
  label: z.string().trim().min(1).max(200),
  type: ItemType,
  critical: z.boolean().optional(),
});

/**
 * Gerar PDF do funil (RN-K01/K02). `deviceId` é um id opaco do dispositivo
 * (sem PII) para o limite de 3/dia. Aceita um checklist editado pelo visitante.
 */
export const generatePdfSchema = z.object({
  title: z.string().trim().min(1).max(200),
  segment: z.string().trim().max(80).optional(),
  items: z.array(publicItemSchema).min(1).max(50),
  deviceId: z.string().trim().min(8).max(100),
});
export type GeneratePdfDto = z.infer<typeof generatePdfSchema>;
