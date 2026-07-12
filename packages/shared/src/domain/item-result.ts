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

/** Lançado quando um item recebe N/A sem ter `allowNa` habilitado (RN-C07). */
export class NaNotAllowedError extends Error {
  constructor() {
    super('N/A não permitido para este item');
    this.name = 'NaNotAllowedError';
  }
}

/** Tipos em que N/A ("não se aplica") faz sentido — resposta objetiva de conformidade. */
const NA_COMPATIBLE: readonly ItemType[] = ['yes_no', 'choice', 'number'];

/**
 * Resolve o resultado de uma resposta considerando N/A (RN-C07) antes de avaliar
 * conformidade (RN-C04). É a autoridade usada no servidor; o cliente aplica a
 * mesma regra na UI otimista.
 *
 * - Valor ausente (null/undefined) em item N/A-compatível: vira `na` se
 *   `config.allowNa`, senão lança `NaNotAllowedError` (o servidor rejeita).
 * - `text`/`photo` não têm N/A: valor vazio é normal (a foto vive em `photos`).
 * - Valor concreto: delega para `evaluateAnswerResult`.
 */
export function resolveAnswerResult(
  type: ItemType,
  config: unknown,
  value: unknown,
): AnswerResult {
  const isEmpty = value === null || value === undefined;
  if (isEmpty && NA_COMPATIBLE.includes(type)) {
    const allowNa = z.object({ allowNa: z.boolean() }).partial().safeParse(config);
    if (allowNa.success && allowNa.data.allowNa === true) return 'na';
    throw new NaNotAllowedError();
  }
  return evaluateAnswerResult(type, config, value);
}
