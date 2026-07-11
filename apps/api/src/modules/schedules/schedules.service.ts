import { Injectable, NotFoundException } from '@nestjs/common';
import { recurrenceSchema } from '@opsck/shared';
import { Prisma, type Schedule } from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { computeOccurrences, type Occurrence } from './recurrence';
import type { CreateScheduleDto, UpdateScheduleDto } from './dto';

@Injectable()
export class SchedulesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async create(orgId: string, userId: string, dto: CreateScheduleDto): Promise<Schedule> {
    await this.assertTemplate(orgId, dto.templateId);
    await this.assertUnit(orgId, dto.unitId);
    const first = dto.recurrence.occurrences[0]!;

    const schedule = await this.prisma.schedule.create({
      data: {
        organizationId: orgId,
        templateId: dto.templateId,
        unitId: dto.unitId,
        sectorId: dto.sectorId ?? null,
        recurrence: dto.recurrence as unknown as Prisma.InputJsonValue,
        windowStartTime: first.window.start,
        windowEndTime: first.window.end,
        toleranceMinutes: dto.toleranceMinutes,
        assigneeConfig: dto.assigneeConfig as unknown as Prisma.InputJsonValue,
        pauseDates: dto.recurrence.pauseDates.map((d) => new Date(`${d}T00:00:00Z`)),
      },
    });
    await this.audit.record({
      orgId,
      actorId: userId,
      action: 'schedule.create',
      entityType: 'schedule',
      entityId: schedule.id,
    });
    return schedule;
  }

  list(orgId: string) {
    return this.prisma.schedule.findMany({
      where: { organizationId: orgId },
      orderBy: { createdAt: 'desc' },
      include: {
        template: { select: { currentVersion: { select: { name: true } } } },
        unit: { select: { name: true, timezone: true } },
      },
    });
  }

  async get(orgId: string, id: string) {
    const schedule = await this.prisma.schedule.findFirst({
      where: { id, organizationId: orgId },
      include: {
        template: { select: { currentVersion: { select: { name: true } } } },
        unit: { select: { name: true, timezone: true } },
      },
    });
    if (!schedule) throw new NotFoundException({ type: 'not_found', title: 'Agendamento não encontrado' });
    return schedule;
  }

  async update(orgId: string, id: string, dto: UpdateScheduleDto): Promise<Schedule> {
    await this.getOwned(orgId, id);
    const data: Prisma.ScheduleUpdateInput = {};
    if (dto.recurrence) {
      const first = dto.recurrence.occurrences[0]!;
      data.recurrence = dto.recurrence as unknown as Prisma.InputJsonValue;
      data.windowStartTime = first.window.start;
      data.windowEndTime = first.window.end;
      data.pauseDates = dto.recurrence.pauseDates.map((d) => new Date(`${d}T00:00:00Z`));
    }
    if (dto.toleranceMinutes != null) data.toleranceMinutes = dto.toleranceMinutes;
    if (dto.assigneeConfig) data.assigneeConfig = dto.assigneeConfig as unknown as Prisma.InputJsonValue;
    if (dto.active != null) data.active = dto.active;
    return this.prisma.schedule.update({ where: { id }, data });
  }

  /** RN-B04 — desativar interrompe a geração de novas execuções; preserva histórico. */
  async deactivate(orgId: string, id: string): Promise<Schedule> {
    await this.getOwned(orgId, id);
    return this.prisma.schedule.update({ where: { id }, data: { active: false } });
  }

  /** S03.1 — preview das próximas ocorrências (no fuso da unidade). */
  async preview(orgId: string, id: string, days: number): Promise<Occurrence[]> {
    const schedule = await this.getOwned(orgId, id);
    const recurrence = recurrenceSchema.parse(schedule.recurrence);
    const from = new Date();
    const to = new Date(from.getTime() + days * 24 * 60 * 60 * 1000);
    return computeOccurrences({
      recurrence,
      toleranceMinutes: schedule.toleranceMinutes,
      timezone: schedule.unit.timezone,
      from,
      to,
    });
  }

  private async getOwned(orgId: string, id: string) {
    const schedule = await this.prisma.schedule.findFirst({
      where: { id, organizationId: orgId },
      include: { unit: { select: { timezone: true, name: true } } },
    });
    if (!schedule) throw new NotFoundException({ type: 'not_found', title: 'Agendamento não encontrado' });
    return schedule;
  }

  private async assertTemplate(orgId: string, templateId: string): Promise<void> {
    const n = await this.prisma.template.count({ where: { id: templateId, organizationId: orgId } });
    if (n === 0) throw new NotFoundException({ type: 'template_not_found', title: 'Template inexistente' });
  }

  private async assertUnit(orgId: string, unitId: string): Promise<void> {
    const n = await this.prisma.unit.count({ where: { id: unitId, organizationId: orgId } });
    if (n === 0) throw new NotFoundException({ type: 'unit_not_found', title: 'Unidade inexistente' });
  }
}
