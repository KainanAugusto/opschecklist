import { describe, expect, it } from 'vitest';
import { annualPriceUsd, monthlyPriceUsd } from './pricing';

describe('monthlyPriceUsd (RN-I01)', () => {
  it('Free é sempre 0', () => {
    expect(monthlyPriceUsd('free', 3)).toBe(0);
  });

  it('Starter não tem desconto multi-unidade', () => {
    expect(monthlyPriceUsd('starter', 2)).toBe(58);
    expect(monthlyPriceUsd('starter', 4)).toBe(116);
  });

  it('Pro: 1–2 unidades sem desconto', () => {
    expect(monthlyPriceUsd('pro', 2)).toBe(98);
  });

  it('Pro: 3+ unidades = −10%', () => {
    // 49 * 3 = 147 * 0.9 = 132.3
    expect(monthlyPriceUsd('pro', 3)).toBe(132.3);
  });

  it('Pro: 6+ unidades = −20%', () => {
    // 49 * 6 = 294 * 0.8 = 235.2
    expect(monthlyPriceUsd('pro', 6)).toBe(235.2);
  });
});

describe('annualPriceUsd (RN-I01)', () => {
  it('anual = 10 meses do mensal', () => {
    expect(annualPriceUsd('starter', 1)).toBe(290);
  });
});
