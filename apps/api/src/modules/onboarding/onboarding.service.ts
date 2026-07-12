import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import { AuditService } from '../audit/audit.service';

const DAY_MS = 24 * 60 * 60 * 1000;
/** Janela da métrica de ativação (doc 01 §8): primeiros 7 dias. */
const ACTIVATION_WINDOW_DAYS = 7;

/**
 * Onboarding self-service (S01.2). O progresso do wizard é DERIVADO dos dados
 * reais (retomável por construção — não guarda um "passo atual"): unidade,
 * setores, checklist publicado, agendamento ativo e equipe. O wizard inteiro é
 * pulável (`dismiss`). Expõe a **métrica de ativação** (doc 01 §8/§110): conta
 * com ≥1 checklist, ≥1 agendamento e ≥1 execução concluída por um não-admin nos
 * primeiros 7 dias — o preditor que o onboarding otimiza.
 */
@Injectable()
export class OnboardingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async getStatus(orgId: string, now: Date = new Date()) {
    const org = await this.prisma.organization.findUniqueOrThrow({
      where: { id: orgId },
      select: { settings: true, createdAt: true },
    });

    const [unit, sectors, publishedChecklists, activeSchedules, team, pendingInvites] =
      await Promise.all([
        this.prisma.unit.findFirst({
          where: { organizationId: orgId, active: true },
          orderBy: { createdAt: 'asc' },
          select: { id: true, name: true, timezone: true },
        }),
        this.prisma.sector.count({ where: { unit: { organizationId: orgId } } }),
        this.prisma.template.count({
          where: { organizationId: orgId, archivedAt: null, publications: { some: {} } },
        }),
        this.prisma.schedule.count({ where: { organizationId: orgId, active: true } }),
        this.prisma.user.count({
          where: {
            organizationId: orgId,
            role: { in: ['manager', 'operator'] },
            status: { in: ['active', 'invited'] },
          },
        }),
        this.prisma.invite.count({
          where: { organizationId: orgId, acceptedAt: null, expiresAt: { gt: now } },
        }),
      ]);

    const steps = {
      unit: { done: unit != null, unit },
      sectors: { done: sectors > 0, count: sectors, optional: true },
      template: { done: publishedChecklists > 0, count: publishedChecklists },
      schedule: { done: activeSchedules > 0, count: activeSchedules },
      team: { done: team > 0 || pendingInvites > 0, count: team + pendingInvites, optional: true },
    };
    // Concluído quando existe o essencial: unidade + checklist publicado + ≥1
    // agendamento ativo (critério de aceite do S01.2).
    const completed = steps.unit.done && steps.template.done && steps.schedule.done;
    const dismissed = readDismissed(org.settings);

    const activation = await this.activation(orgId, org.createdAt, {
      hasChecklist: steps.template.done,
      hasSchedule: steps.schedule.done,
    });

    return { steps, completed, dismissed, activation };
  }

  /** Pula o wizard (RN — "pulável"): grava a marca em `organizations.settings`. */
  async dismiss(orgId: string, actorId: string) {
    const org = await this.prisma.organization.findUniqueOrThrow({
      where: { id: orgId },
      select: { settings: true },
    });
    const settings = mergeDismissed(org.settings);
    await this.prisma.organization.update({ where: { id: orgId }, data: { settings } });
    await this.audit.record({
      orgId,
      actorId,
      action: 'onboarding.dismissed',
      entityType: 'organization',
      entityId: orgId,
    });
    return { dismissed: true };
  }

  private async activation(
    orgId: string,
    createdAt: Date,
    flags: { hasChecklist: boolean; hasSchedule: boolean },
  ) {
    const deadline = new Date(createdAt.getTime() + ACTIVATION_WINDOW_DAYS * DAY_MS);
    // ≥1 execução concluída por um usuário NÃO-admin dentro da janela (doc 01 §110).
    const nonAdminCompletion = await this.prisma.execution.findFirst({
      where: {
        organizationId: orgId,
        status: { in: ['completed', 'completed_late'] },
        completedAt: { not: null, lte: deadline },
        completedByUser: { role: { not: 'admin' } },
      },
      select: { id: true },
    });
    const hasNonAdminCompletion = nonAdminCompletion != null;
    return {
      activated: flags.hasChecklist && flags.hasSchedule && hasNonAdminCompletion,
      hasChecklist: flags.hasChecklist,
      hasSchedule: flags.hasSchedule,
      hasNonAdminCompletion,
      deadline: deadline.toISOString(),
    };
  }
}

function readDismissed(settings: Prisma.JsonValue): boolean {
  const s = settings as Record<string, unknown> | null;
  const onboarding = s?.onboarding as Record<string, unknown> | undefined;
  return onboarding?.dismissed === true;
}

function mergeDismissed(settings: Prisma.JsonValue): Prisma.InputJsonValue {
  const base = settings && typeof settings === 'object' && !Array.isArray(settings) ? settings : {};
  return { ...(base as Record<string, unknown>), onboarding: { dismissed: true } };
}
