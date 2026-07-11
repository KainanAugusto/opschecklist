/**
 * Constantes derivadas diretamente das regras de negócio (doc 02).
 * Centralizadas para que front e back nunca divirjam nos números das RNs.
 */
export const RN = {
  /** RN-A05 — convite de usuário. */
  invite: { expiryDays: 7 },
  /** RN-A06 — PIN de operador. */
  pin: { minLength: 4, maxLength: 6 },
  /** RN-A07 — modo quiosque. */
  kiosk: { deviceExpiryDays: 30, operatorIdleMinutes: 15 },
  /** Execução e agendamento (RN-D04, RN-D05, RN-H02). */
  execution: {
    materializeAheadHours: 48,
    defaultToleranceMinutes: 240, // padrão 4h
    windowExpiryReminderMinutes: 60,
  },
  /** RN-E09 / doc 05 §6.5 — fotos. */
  photo: { maxDimensionPx: 1920, maxPerItem: 10, pendingUploadWarnHours: 72 },
  /** RN-I02 — limites do plano Free. */
  free: { maxUnits: 1, maxActiveChecklists: 3, maxUsers: 5, historyDays: 7 },
  /** RN-I01 — preços e descontos multi-unidade. Descontos ordenados do maior p/ o menor. */
  pricing: {
    starterMonthlyUsd: 29,
    proMonthlyUsd: 49,
    multiUnitDiscounts: [
      { minUnits: 6, discount: 0.2 },
      { minUnits: 3, discount: 0.1 },
    ],
    annualMonthsCharged: 10, // anual = 10 meses (2 grátis)
  },
  /** RN-I03/I05, RN-J02 — ciclo de vida de billing e retenção. */
  billing: {
    trialDays: 14,
    dunningDays: 14,
    readOnlyDays: 60,
    postCancelRetentionMonths: 12,
  },
  /** RN-G04 — SLA de atribuição de NC crítica. */
  issue: { criticalAssignSlaHours: 24 },
  /** RN-H02 — resumo diário do gestor, 07:00 no fuso da unidade. */
  digest: { hourLocal: 7 },
  /** RN-K02 — limite do gerador público por dispositivo. */
  publicGenerator: { freeDownloadsPerDay: 3 },
} as const;
