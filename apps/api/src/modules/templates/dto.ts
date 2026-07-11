import { ItemType, itemConfigSchemaFor } from '@opsck/shared';
import { z } from 'zod';

/**
 * Criação mínima de template (o suficiente para haver o que duplicar/arquivar
 * no S02.4). O editor completo com drag-and-drop e preview é S02.1 (Sprint 2).
 * A config de cada item é validada contra o schema do seu tipo (packages/shared).
 */
const createItemSchema = z
  .object({
    type: ItemType,
    label: z.string().trim().min(1).max(240),
    critical: z.boolean().default(false),
    config: z.record(z.unknown()).default({}),
  })
  .superRefine((item, ctx) => {
    const result = itemConfigSchemaFor(item.type).safeParse(item.config);
    if (!result.success) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `config inválida para item do tipo ${item.type}`,
        path: ['config'],
      });
    }
  });

export const createTemplateSchema = z.object({
  name: z.string().trim().min(1).max(160),
  description: z.string().max(2000).optional(),
  items: z.array(createItemSchema).min(1),
});
export type CreateTemplateDto = z.infer<typeof createTemplateSchema>;
