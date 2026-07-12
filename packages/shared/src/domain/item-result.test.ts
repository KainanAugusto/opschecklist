import { describe, expect, it } from 'vitest';
import { NaNotAllowedError, evaluateAnswerResult, resolveAnswerResult } from './item-result';

describe('evaluateAnswerResult (RN-C04)', () => {
  it('sim/não: "não" reprova por padrão (failOn=no)', () => {
    expect(evaluateAnswerResult('yes_no', { failOn: 'no' }, false)).toBe('fail');
    expect(evaluateAnswerResult('yes_no', { failOn: 'no' }, true)).toBe('pass');
  });

  it('sim/não: failOn configurável para "sim"', () => {
    expect(evaluateAnswerResult('yes_no', { failOn: 'yes' }, true)).toBe('fail');
    expect(evaluateAnswerResult('yes_no', { failOn: 'yes' }, false)).toBe('pass');
  });

  it('múltipla escolha: opção marcada como reprovada dispara fail', () => {
    const config = {
      options: [
        { id: 'ok', label: 'Limpo', fails: false },
        { id: 'bad', label: 'Sujo', fails: true },
      ],
    };
    expect(evaluateAnswerResult('choice', config, ['bad'])).toBe('fail');
    expect(evaluateAnswerResult('choice', config, ['ok'])).toBe('pass');
  });

  it('número: valor fora da faixa reprova', () => {
    const config = { min: -18, max: -14, unit: '°C' };
    expect(evaluateAnswerResult('number', config, -12)).toBe('fail'); // acima do máx
    expect(evaluateAnswerResult('number', config, -20)).toBe('fail'); // abaixo do mín
    expect(evaluateAnswerResult('number', config, -16)).toBe('pass');
  });

  it('texto e foto nunca reprovam por si', () => {
    expect(evaluateAnswerResult('text', {}, 'qualquer observação')).toBe('pass');
    expect(evaluateAnswerResult('photo', {}, null)).toBe('pass');
  });
});

describe('resolveAnswerResult — N/A (RN-C07)', () => {
  it('valor nulo com allowNa=true vira "na"', () => {
    expect(resolveAnswerResult('yes_no', { failOn: 'no', allowNa: true }, null)).toBe('na');
    expect(resolveAnswerResult('number', { min: -18, max: -14, allowNa: true }, null)).toBe('na');
    expect(
      resolveAnswerResult('choice', { options: [{ id: 'a' }], allowNa: true }, null),
    ).toBe('na');
  });

  it('valor nulo sem allowNa é rejeitado', () => {
    expect(() => resolveAnswerResult('yes_no', { failOn: 'no' }, null)).toThrow(NaNotAllowedError);
    expect(() => resolveAnswerResult('number', { allowNa: false }, null)).toThrow(NaNotAllowedError);
  });

  it('foto com valor nulo é resposta normal, não N/A', () => {
    expect(resolveAnswerResult('photo', { allowNa: false }, null)).toBe('pass');
  });

  it('valor concreto delega para a avaliação de conformidade', () => {
    expect(resolveAnswerResult('yes_no', { failOn: 'no', allowNa: true }, false)).toBe('fail');
    expect(resolveAnswerResult('number', { min: -18, max: -14 }, -16)).toBe('pass');
  });
});
