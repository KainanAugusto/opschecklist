import { RN } from '../constants';
import type { Plan, SubscriptionStatus } from '../enums';

/**
 * Regras de plano, limites e ciclo de vida de billing (RN-I). Funções puras —
 * a fonte da verdade dos números vive em `RN` (constants). O enforcement é
 * server-side (RN-I06); o cliente apenas exibe o que estas funções derivam.
 */

/** Limites por plano (RN-I02). `null` = ilimitado no MVP. */
export interface PlanLimits {
  maxUnits: number | null;
  maxActiveChecklists: number | null;
  maxUsers: number | null;
  historyDays: number | null;
  pdfExport: boolean;
  scheduledReports: boolean;
}

export function planLimits(plan: Plan): PlanLimits {
  if (plan === 'free') {
    return {
      maxUnits: RN.free.maxUnits,
      maxActiveChecklists: RN.free.maxActiveChecklists,
      maxUsers: RN.free.maxUsers,
      historyDays: RN.free.historyDays,
      pdfExport: false, // RN-I02 — sem export PDF de histórico no Free
      scheduledReports: false,
    };
  }
  // Starter/Pro: cobrança por unidade, sem teto de contagem no MVP (RN-I01).
  return {
    maxUnits: null,
    maxActiveChecklists: null,
    maxUsers: null,
    historyDays: null,
    pdfExport: true,
    scheduledReports: plan === 'pro',
  };
}

/** Situação da conta para fins de enforcement (RN-I03/I05). */
export type AccountStatus = 'active' | 'read_only' | 'archived';

/** Recurso limitável (RN-I02). */
export type LimitKind = 'units' | 'activeChecklists' | 'users';

export interface Usage {
  units: number;
  activeChecklists: number;
  users: number;
}

export interface LifecycleInput {
  /** Plano persistido na organização. */
  plan: Plan;
  /** Espelho do status da assinatura Stripe, se houver (RN-I01). */
  subscriptionStatus?: SubscriptionStatus | null;
  /** Fim do trial sem cartão (RN-I03). `null` = trial nunca iniciado. */
  trialEndsAt?: Date | null;
  /** Início do período de inadimplência (RN-I05, dunning). */
  pastDueSince?: Date | null;
  /** Início do modo leitura por inadimplência (RN-I05). */
  readOnlySince?: Date | null;
  usage: Usage;
  now: Date;
}

export interface AccountState {
  /** Plano EFETIVO após o ciclo de vida (trial expirado → free). */
  plan: Plan;
  status: AccountStatus;
  /** Limites do plano efetivo excedidos (RN-I02). */
  exceeded: LimitKind[];
  reason: 'ok' | 'trial' | 'trial_expired' | 'over_limit' | 'dunning' | 'archived';
}

const DAY_MS = 24 * 60 * 60 * 1000;
const daysBetween = (from: Date, to: Date) => (to.getTime() - from.getTime()) / DAY_MS;

/** Assinatura paga vigente (não conta trialing sem cobrança). */
const isPaidActive = (s?: SubscriptionStatus | null) => s === 'active' || s === 'trialing';

/** Quais limites do plano estão excedidos pelo uso atual (RN-I02). */
export function exceededLimits(plan: Plan, usage: Usage): LimitKind[] {
  const limits = planLimits(plan);
  const over: LimitKind[] = [];
  if (limits.maxUnits !== null && usage.units > limits.maxUnits) over.push('units');
  if (limits.maxActiveChecklists !== null && usage.activeChecklists > limits.maxActiveChecklists) {
    over.push('activeChecklists');
  }
  if (limits.maxUsers !== null && usage.users > limits.maxUsers) over.push('users');
  return over;
}

/**
 * Deriva o estado da conta (plano efetivo + situação) a partir do ciclo de vida
 * (RN-I03/I05). Pura: o job de billing persiste o resultado, o webhook alimenta
 * os campos de entrada. Ordem das regras:
 *  1. Assinatura paga vigente → ativo no plano assinado.
 *  2. Inadimplência (past_due/unpaid) → dunning; após 14d, leitura; após +60d, arquivada.
 *  3. Trial vigente → ativo (plano concedido). Trial expirado → degrada para Free;
 *     se exceder limites do Free, entra em modo leitura (RN-I03).
 *  4. Sem trial/assinatura → Free; excedeu limite → leitura.
 */
export function deriveAccountState(input: LifecycleInput): AccountState {
  const {
    plan,
    subscriptionStatus: sub,
    trialEndsAt,
    pastDueSince,
    readOnlySince,
    usage,
    now,
  } = input;

  // 2. Inadimplência tem precedência sobre tudo (RN-I05).
  if (sub === 'past_due' || sub === 'unpaid') {
    if (readOnlySince && daysBetween(readOnlySince, now) >= RN.billing.readOnlyDays) {
      return { plan, status: 'archived', exceeded: [], reason: 'archived' };
    }
    if (pastDueSince && daysBetween(pastDueSince, now) >= RN.billing.dunningDays) {
      return { plan, status: 'read_only', exceeded: [], reason: 'dunning' };
    }
    // Ainda no período de dunning: continua operando com avisos.
    return { plan, status: 'active', exceeded: [], reason: 'dunning' };
  }

  // 1. Assinatura paga vigente.
  if (isPaidActive(sub)) {
    return { plan, status: 'active', exceeded: exceededLimits(plan, usage), reason: 'ok' };
  }

  // 3. Trial (sem cartão) vigente.
  if (trialEndsAt && now < trialEndsAt) {
    return { plan, status: 'active', exceeded: [], reason: 'trial' };
  }

  // 3b/4. Sem assinatura e sem trial vigente → plano efetivo = Free.
  const effectivePlan: Plan = 'free';
  const exceeded = exceededLimits(effectivePlan, usage);
  const wasTrial = trialEndsAt != null && now >= trialEndsAt;
  if (exceeded.length > 0) {
    return { plan: effectivePlan, status: 'read_only', exceeded, reason: 'over_limit' };
  }
  return {
    plan: effectivePlan,
    status: 'active',
    exceeded: [],
    reason: wasTrial ? 'trial_expired' : 'ok',
  };
}
