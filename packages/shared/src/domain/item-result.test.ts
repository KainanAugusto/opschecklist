import { describe, expect, it } from 'vitest';
import { evaluateAnswerResult } from './item-result';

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
