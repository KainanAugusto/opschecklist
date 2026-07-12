import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { DateTime } from 'luxon';
import { PrismaService } from '../../common/prisma/prisma.service';
import { AuditService } from '../audit/audit.service';

/**
 * Resumo diário do Gestor (E06/S06.4, RN-H02): às **07:00 no fuso da unidade**
 * (RN-B03), pendências de ontem + agenda de hoje, uma notificação por unidade
 * para Admin/Gestor vinculados a ela (RN-A04). Roda a cada 15 min pelo job
 * `digest-daily`; dispara na primeira execução dentro da hora 07 local e é
 * idempotente por unidade × dia local (não reenvia). Usuários desativados não
 * recebem (RN-H03) — a entrega do canal já os pula, e aqui nem geramos a linha.
 */
@Injectable()
export class DigestService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  /** Gera os resumos das unidades cujo horário local está na janela das 07h. */
  async runDailyDigests(now: Date = new Date()): Promise<{ sent: number }> {
    const units = await this.prisma.unit.findMany({
      where: { active: true },
      select: { id: true, name: true, timezone: true, organizationId: true },
    });

    let sent = 0;
    for (const unit of units) {
      const local = DateTime.fromJSDate(now, { zone: unit.timezone });
      if (!local.isValid || local.hour !== 7) continue; // janela das 07h locais

      const today = local.toISODate();
      if (!today) continue;
      if (await this.alreadySent(unit.id, today)) continue;

      const yesterday = local.minus({ days: 1 }).toISODate();
      if (await this.buildAndSend(unit, today, yesterday)) sent++;
    }
    return { sent };
  }

  // — helpers —

  private async alreadySent(unitId: string, localDate: string): Promise<boolean> {
    const existing = await this.prisma.notification.findFirst({
      where: {
        type: 'digest.daily',
        AND: [
          { payload: { path: ['unitId'], equals: unitId } },
          { payload: { path: ['date'], equals: localDate } },
        ],
      },
      select: { id: true },
    });
    return existing != null;
  }

  private async buildAndSend(
    unit: { id: string; name: string; organizationId: string },
    today: string,
    yesterday: string | null,
  ): Promise<boolean> {
    const recipients = await this.prisma.user.findMany({
      where: {
        organizationId: unit.organizationId,
        status: 'active',
        role: { in: ['admin', 'manager'] },
        userUnits: { some: { unitId: unit.id } },
      },
      select: { id: true },
    });
    if (recipients.length === 0) return false;

    const [missedYesterday, overdueOpen, todayScheduled, todayAvailable, todayTotal] =
      await Promise.all([
        yesterday
          ? this.prisma.execution.count({
              where: { unitId: unit.id, status: 'missed', scheduledDate: dateOnly(yesterday) },
            })
          : Promise.resolve(0),
        this.prisma.execution.count({ where: { unitId: unit.id, status: 'overdue' } }),
        this.prisma.execution.count({
          where: { unitId: unit.id, status: 'scheduled', scheduledDate: dateOnly(today) },
        }),
        this.prisma.execution.count({
          where: { unitId: unit.id, status: 'available', scheduledDate: dateOnly(today) },
        }),
        this.prisma.execution.count({
          where: { unitId: unit.id, scheduledDate: dateOnly(today) },
        }),
      ]);

    const payload: Prisma.InputJsonValue = {
      unitId: unit.id,
      unitName: unit.name,
      date: today,
      title: `Resumo diário — ${unit.name}`,
      missedYesterday,
      overdueOpen,
      todayScheduled,
      todayAvailable,
      todayTotal,
    };

    await this.prisma.$transaction(async (tx) => {
      await tx.notification.createMany({
        data: recipients.map((r) => ({ userId: r.id, type: 'digest.daily', payload })),
      });
      await this.audit.record(
        {
          orgId: unit.organizationId,
          actorId: null,
          action: 'digest.daily',
          entityType: 'unit',
          entityId: unit.id,
          diff: { date: today, recipients: recipients.length },
        },
        tx,
      );
    });
    return true;
  }
}

const dateOnly = (ymd: string): Date => new Date(`${ymd}T00:00:00.000Z`);
