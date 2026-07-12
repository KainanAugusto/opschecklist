import { z } from 'zod';
import type { AnswerResult, ItemType } from '../enums';
import { choiceConfig, numberConfig, yesNoConfig } from '../schemas/item';

/**
 * Avalia se uma resposta aprova ou reprova (RN-C04). Função pura — mesma lógica
 * no cliente (UI otimista) e no servidor (autoridade). `text` e `photo` não
 * reprovam por si e ficam fora do denominador de conformidade por TIPO (RN-E10).
 * N/A só é permitido se config.allowNa = true (RN-C07).
 */
export function evaluateAnswerResult(
  type: ItemType,
  config: unknown,
  value: unknown,
): AnswerResult {
  switch (type) {
    case 'yes_no': {
      const c = yesNoConfig.parse(config);
      // N/A is handled by the client/UI layer — if value is null and allowNa=true,
      // the client should send result='na' explicitly, not call this function.
      // Here we only evaluate concrete yes/no answers.
      const answeredYes = z.boolean().parse(value);
      const failed = c.failOn === 'yes' ? answeredYes : !answeredYes;
      return failed ? 'fail' : 'pass';
    }
    case 'choice': {
      const c = choiceConfig.parse(config);
      const selected = z.array(z.string()).parse(value);
      const failed = c.options.some((o) => o.fails && selected.includes(o.id));
      return failed ? 'fail' : 'pass';
    }
    case 'number': {
      const c = numberConfig.parse(config);
      const v = z.number().parse(value);
      const failed = (c.min != null && v < c.min) || (c.max != null && v > c.max);
      return failed ? 'fail' : 'pass';
    }
    case 'text':
    case 'photo':
      return 'pass';
  }
}
