import { describe, expect, it } from 'vitest';
import {
  executionConformity,
  punctuality,
  unitPeriodConformity,
  type ConformityAnswer,
  type PeriodExecution,
} from './conformity';

describe('executionConformity (RN-E10)', () => {
  it('exclui texto/foto e N/A do denominador', () => {
    const answers: ConformityAnswer[] = [
      { type: 'yes_no', result: 'pass' },
      { type: 'number', result: 'fail' },
      { type: 'text', result: 'pass' }, // fora do denominador (tipo)
      { type: 'photo', result: 'pass' }, // fora do denominador (tipo)
      { type: 'choice', result: 'na' }, // fora do denominador (N/A)
    ];
    // 1 aprovado / 2 computáveis = 0.5
    expect(executionConformity(answers)).toBe(0.5);
  });

  it('retorna null quando não há item computável', () => {
    expect(
      executionConformity([
        { type: 'text', result: 'pass' },
        { type: 'photo', result: 'pass' },
      ]),
    ).toBeNull();
  });

  it('100% quando todos aprovam', () => {
    expect(
      executionConformity([
        { type: 'yes_no', result: 'pass' },
        { type: 'number', result: 'pass' },
      ]),
    ).toBe(1);
  });
});

describe('unitPeriodConformity (RN-E10)', () => {
  it('conta execução missed como 0% no denominador', () => {
    const execs: PeriodExecution[] = [
      { status: 'completed', conformity: 1 },
      { status: 'missed', conformity: null }, // entra como 0
      { status: 'in_progress', conformity: null }, // ignorada (não terminal)
    ];
    // (1 + 0) / 2 = 0.5
    expect(unitPeriodConformity(execs)).toBe(0.5);
  });

  it('null sem execuções terminais', () => {
    expect(unitPeriodConformity([{ status: 'available', conformity: null }])).toBeNull();
  });
});

describe('punctuality (RN-E10)', () => {
  it('só completed no prazo conta como pontual', () => {
    const execs: PeriodExecution[] = [
      { status: 'completed', conformity: 1 },
      { status: 'completed_late', conformity: 1 },
      { status: 'missed', conformity: null },
    ];
    // 1 / 3
    expect(punctuality(execs)).toBeCloseTo(1 / 3);
  });
});
