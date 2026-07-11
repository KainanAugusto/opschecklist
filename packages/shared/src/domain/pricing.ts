import { RN } from '../constants';
import type { Plan } from '../enums';

/**
 * Preço mensal total por número de unidades ativas (RN-I01). Free = 0.
 * Pro aplica desconto progressivo multi-unidade (3+ = −10%, 6+ = −20%);
 * Starter não tem desconto.
 */
export function monthlyPriceUsd(plan: Plan, units: number): number {
  if (plan === 'free' || units <= 0) return 0;
  const perUnit = plan === 'pro' ? RN.pricing.proMonthlyUsd : RN.pricing.starterMonthlyUsd;
  const gross = perUnit * units;
  if (plan !== 'pro') return gross;
  const tier = RN.pricing.multiUnitDiscounts.find((d) => units >= d.minUnits);
  const discount = tier?.discount ?? 0;
  return Math.round(gross * (1 - discount) * 100) / 100;
}

/** Preço anual (RN-I01): anual = 10 meses do mensal (2 grátis). */
export function annualPriceUsd(plan: Plan, units: number): number {
  return monthlyPriceUsd(plan, units) * RN.pricing.annualMonthsCharged;
}
