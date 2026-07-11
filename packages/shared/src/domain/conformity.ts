import type { AnswerResult, ExecutionStatus, ItemType } from '../enums';

/**
 * Cálculos de conformidade e pontualidade (RN-E10). Funções puras — camada de
 * testes de unidade do doc 05 §9.
 */

export interface ConformityAnswer {
  type: ItemType;
  result: AnswerResult;
}

/**
 * Conformidade por execução = aprovados / (aprovados + reprovados).
 * N/A e itens de texto/foto puros ficam fora do denominador.
 * Retorna null quando não há item computável (denominador zero).
 */
export function executionConformity(answers: ConformityAnswer[]): number | null {
  const counted = answers.filter(
    (a) => a.type !== 'text' && a.type !== 'photo' && a.result !== 'na',
  );
  if (counted.length === 0) return null;
  const passed = counted.filter((a) => a.result === 'pass').length;
  return passed / counted.length;
}

export interface PeriodExecution {
  status: ExecutionStatus;
  /** Conformidade da própria execução (0..1) ou null se não computável. */
  conformity: number | null;
}

const isTerminal = (s: ExecutionStatus) =>
  s === 'completed' || s === 'completed_late' || s === 'missed';

/**
 * Conformidade da unidade no período = média das execuções concluídas, com
 * execuções `missed` entrando como 0% (RN-E10). Null sem execuções relevantes.
 */
export function unitPeriodConformity(executions: PeriodExecution[]): number | null {
  const relevant = executions.filter((e) => isTerminal(e.status));
  if (relevant.length === 0) return null;
  const sum = relevant.reduce(
    (acc, e) => acc + (e.status === 'missed' ? 0 : (e.conformity ?? 0)),
    0,
  );
  return sum / relevant.length;
}

/**
 * Pontualidade = concluídas dentro da janela / total esperado (RN-E10).
 * "Dentro da janela" = `completed` (exclui `completed_late` e `missed`).
 */
export function punctuality(executions: PeriodExecution[]): number | null {
  const expected = executions.filter((e) => isTerminal(e.status));
  if (expected.length === 0) return null;
  const onTime = expected.filter((e) => e.status === 'completed').length;
  return onTime / expected.length;
}
