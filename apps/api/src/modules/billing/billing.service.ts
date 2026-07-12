import { BadRequestException, ForbiddenException, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { $Enums } from '@prisma/client';
import {
  deriveAccountState,
  monthlyPriceUsd,
  planLimits,
  RN,
  type AccountState,
  type LimitKind,
  type Usage,
} from '@opsck/shared';
import { PrismaService } from '../../common/prisma/prisma.service';
import { AuditService } from '../audit/audit.service';

type Plan = $Enums.Plan;
type SubStatus = $Enums.SubscriptionStatus;

/**
 * Planos, limites e ciclo de vida de billing (E08, RN-I). O enforcement é
 * server-side (RN-I06): esta camada calcula uso × limites e a situação da conta
 * (ativo/leitura/arquivada) com as funções puras do `@opsck/shared`, persiste as
 * transições (job/webhook) e expõe os asserts que os guards usam. A integração
 * Stripe (Checkout/Portal/webhooks) fica no `BillingStripeService`.
 */
@Injectable()
export class BillingService {
  private readonly logger = new Logger(BillingService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly audit: AuditService,
  ) {}

  // ————————————————————————————————— Uso —————————————————————————————————

  /** Uso corrente da organização para confronto com os limites (RN-I02). */
  async getUsage(orgId: string, now: Date = new Date()): Promise<Usage> {
    const [units, activeChecklists, activeUsers, pendingInvites] = await Promise.all([
      this.prisma.unit.count({ where: { organizationId: orgId, active: true } }),
      this.prisma.template.count({
        where: { organizationId: orgId, archivedAt: null, publications: { some: {} } },
      }),
      this.prisma.user.count({
        where: { organizationId: orgId, status: { in: ['active', 'invited'] } },
      }),
      this.prisma.invite.count({
        where: { organizationId: orgId, acceptedAt: null, expiresAt: { gt: now } },
      }),
    ]);
    return { units, activeChecklists, users: activeUsers + pendingInvites };
  }

  // ————————————————————————————— Status (RN-I06) —————————————————————————————

  async getStatus(orgId: string, now: Date = new Date()) {
    const org = await this.prisma.organization.findUniqueOrThrow({
      where: { id: orgId },
      include: { subscription: true },
    });
    const usage = await this.getUsage(orgId, now);
    const state = this.deriveState(org, usage, now);
    const limits = planLimits(state.plan);
    return {
      plan: state.plan,
      accountStatus: state.status,
      reason: state.reason,
      exceeded: state.exceeded,
      trialEndsAt: org.trialEndsAt?.toISOString() ?? null,
      trialUsed: org.trialEndsAt != null,
      limits,
      usage,
      monthlyPriceUsd: monthlyPriceUsd(state.plan, org.subscription?.unitQuantity ?? usage.units),
      subscription: org.subscription
        ? {
            status: org.subscription.status,
            currentPeriodEnd: org.subscription.currentPeriodEnd?.toISOString() ?? null,
            unitQuantity: org.subscription.unitQuantity,
          }
        : null,
      stripeConfigured: Boolean(this.config.get<string>('STRIPE_SECRET_KEY')),
    };
  }

  // ————————————————————————————— Trial (RN-I03) —————————————————————————————

  /** Inicia o trial de 14 dias de Pro, sem cartão, uma vez por organização. */
  async startTrial(orgId: string, now: Date = new Date()) {
    const org = await this.prisma.organization.findUniqueOrThrow({ where: { id: orgId } });
    if (org.trialEndsAt != null) {
      throw new BadRequestException({
        type: 'trial_already_used',
        title: 'O trial já foi utilizado por esta organização',
      });
    }
    const trialEndsAt = new Date(now.getTime() + RN.billing.trialDays * 24 * 60 * 60 * 1000);
    await this.prisma.organization.update({
      where: { id: orgId },
      data: { plan: 'pro', trialEndsAt, accountStatus: 'active' },
    });
    await this.audit.record({
      orgId,
      actorId: null,
      action: 'billing.trial_started',
      entityType: 'organization',
      entityId: orgId,
      diff: { trialEndsAt: trialEndsAt.toISOString() },
    });
    return this.getStatus(orgId, now);
  }

  // ——————————————————————————— Ciclo de vida (job) ———————————————————————————

  /**
   * Recalcula e persiste plano efetivo + situação da conta de uma organização
   * (RN-I03/I05). Idempotente. Gerencia o carimbo `readOnlySince` na entrada em
   * modo leitura por inadimplência, para o relógio de arquivamento (60d) correr.
   */
  async computeAndApply(orgId: string, now: Date = new Date()): Promise<AccountState> {
    const org = await this.prisma.organization.findUniqueOrThrow({
      where: { id: orgId },
      include: { subscription: true },
    });
    const usage = await this.getUsage(orgId, now);
    const state = this.deriveState(org, usage, now);

    if (org.plan !== state.plan || org.accountStatus !== state.status) {
      await this.prisma.organization.update({
        where: { id: orgId },
        data: { plan: state.plan, accountStatus: state.status },
      });
      await this.audit.record({
        orgId,
        actorId: null,
        action: 'billing.state_changed',
        entityType: 'organization',
        entityId: orgId,
        diff: {
          from: { plan: org.plan, status: org.accountStatus },
          to: { plan: state.plan, status: state.status },
          reason: state.reason,
        },
      });
    }

    // Carimba o início do modo leitura por inadimplência (relógio dos 60d).
    if (
      state.status === 'read_only' &&
      state.reason === 'dunning' &&
      org.subscription &&
      !org.subscription.readOnlySince
    ) {
      await this.prisma.subscription.update({
        where: { organizationId: orgId },
        data: { readOnlySince: now },
      });
    }
    return state;
  }

  /** Roda o ciclo de vida para todas as orgs com trial ou assinatura (job diário). */
  async runLifecycle(now: Date = new Date()): Promise<{ processed: number }> {
    const orgs = await this.prisma.organization.findMany({
      where: {
        OR: [
          { trialEndsAt: { not: null } },
          { subscription: { isNot: null } },
          { accountStatus: { not: 'active' } },
        ],
      },
      select: { id: true },
    });
    for (const o of orgs) await this.computeAndApply(o.id, now);
    return { processed: orgs.length };
  }

  private deriveState(
    org: {
      plan: Plan;
      trialEndsAt: Date | null;
      subscription: {
        status: SubStatus;
        pastDueSince: Date | null;
        readOnlySince: Date | null;
      } | null;
    },
    usage: Usage,
    now: Date,
  ): AccountState {
    return deriveAccountState({
      plan: org.plan,
      subscriptionStatus: org.subscription?.status ?? null,
      trialEndsAt: org.trialEndsAt,
      pastDueSince: org.subscription?.pastDueSince ?? null,
      readOnlySince: org.subscription?.readOnlySince ?? null,
      usage,
      now,
    });
  }

  // ————————————————————————————— Enforcement —————————————————————————————

  /** RN-I03/I06 — bloqueia mutação quando a conta não está `active` (modo leitura). */
  async assertWritable(orgId: string): Promise<void> {
    const org = await this.prisma.organization.findUnique({
      where: { id: orgId },
      select: { accountStatus: true },
    });
    if (org && org.accountStatus !== 'active') {
      throw new ForbiddenException({
        type: 'account_read_only',
        title:
          org.accountStatus === 'archived'
            ? 'Conta arquivada por inadimplência — regularize o pagamento para reativar.'
            : 'Conta em modo leitura — assine ou regularize o pagamento para voltar a operar.',
      });
    }
  }

  /**
   * RN-I02/I06 — barra a criação de um recurso que estouraria o limite do plano.
   * `addend` já contabiliza o novo recurso. Para `activeChecklists`, o chamador
   * passa o total previsto (o guard de publicação calcula o delta).
   */
  async assertWithinLimit(orgId: string, kind: LimitKind, projectedTotal: number): Promise<void> {
    const org = await this.prisma.organization.findUniqueOrThrow({
      where: { id: orgId },
      select: { plan: true },
    });
    const limits = planLimits(org.plan);
    const max =
      kind === 'units'
        ? limits.maxUnits
        : kind === 'activeChecklists'
          ? limits.maxActiveChecklists
          : limits.maxUsers;
    if (max !== null && projectedTotal > max) {
      throw new ForbiddenException({
        type: 'plan_limit_exceeded',
        title: `Limite do plano ${org.plan.toUpperCase()} atingido (${labelFor(kind)}: máx. ${max}). Faça upgrade para ampliar.`,
        errors: [{ kind, max, projected: projectedTotal }],
      });
    }
  }

  /** Total previsto de checklists ativos após publicar/despublicar um template. */
  async projectedActiveChecklists(
    orgId: string,
    templateId: string,
    willBeActive: boolean,
  ): Promise<number> {
    const activeOthers = await this.prisma.template.count({
      where: {
        organizationId: orgId,
        archivedAt: null,
        publications: { some: {} },
        id: { not: templateId },
      },
    });
    return activeOthers + (willBeActive ? 1 : 0);
  }
}

const labelFor = (kind: LimitKind): string =>
  kind === 'units' ? 'unidades' : kind === 'activeChecklists' ? 'checklists ativos' : 'usuários';
