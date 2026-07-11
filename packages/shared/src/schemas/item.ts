import { z } from 'zod';
import { type ItemType } from '../enums';

/**
 * Formas JSONB de `template_items.config` por tipo de item (RN-C02–C07).
 * O banco não valida essas formas — este schema Zod é a fonte da verdade
 * (doc 04 §5), compartilhado entre front e back.
 */

const baseItemConfig = z.object({
  allowNa: z.boolean().default(false), // RN-C07
  requirePhoto: z.boolean().default(false), // evidência complementar (RN-C02)
  requireNote: z.boolean().default(false),
});

/** sim/não — `failOn` define qual resposta reprova (RN-C04). */
export const yesNoConfig = baseItemConfig.extend({
  failOn: z.enum(['no', 'yes']).default('no'),
});

export const choiceOption = z.object({
  id: z.string().min(1),
  label: z.string().min(1),
  fails: z.boolean().default(false), // opção marcada como reprovada (RN-C04)
});

/** múltipla escolha — opções com marcação de quais reprovam (RN-C02/C04). */
export const choiceConfig = baseItemConfig.extend({
  options: z.array(choiceOption).min(2),
  multiple: z.boolean().default(false),
});

/** número — faixa aceitável mín/máx e unidade de medida (RN-C02/C04). */
export const numberConfig = baseItemConfig.extend({
  min: z.number().nullable().default(null),
  max: z.number().nullable().default(null),
  unit: z.string().optional(),
});

/** texto livre — não reprova por si (RN-C04). */
export const textConfig = baseItemConfig;

/** foto — captura obrigatória; `cameraOnly` restringe à câmera (RN-E09). */
export const photoConfig = baseItemConfig.extend({
  cameraOnly: z.boolean().default(false),
});

export type YesNoConfig = z.infer<typeof yesNoConfig>;
export type ChoiceConfig = z.infer<typeof choiceConfig>;
export type NumberConfig = z.infer<typeof numberConfig>;
export type TextConfig = z.infer<typeof textConfig>;
export type PhotoConfig = z.infer<typeof photoConfig>;

/** Retorna o schema de config correto para um tipo de item. */
export function itemConfigSchemaFor(type: z.infer<typeof ItemType>) {
  switch (type) {
    case 'yes_no':
      return yesNoConfig;
    case 'choice':
      return choiceConfig;
    case 'number':
      return numberConfig;
    case 'text':
      return textConfig;
    case 'photo':
      return photoConfig;
  }
}

/** Retorna o schema do valor de resposta esperado para um tipo de item. */
export function answerValueSchemaFor(type: z.infer<typeof ItemType>) {
  switch (type) {
    case 'yes_no':
      return z.boolean(); // true = "sim"
    case 'choice':
      return z.array(z.string().min(1)); // ids de opções selecionadas
    case 'number':
      return z.number();
    case 'text':
      return z.string();
    case 'photo':
      return z.null(); // a foto vive em `photos`, não no value da answer
  }
}
