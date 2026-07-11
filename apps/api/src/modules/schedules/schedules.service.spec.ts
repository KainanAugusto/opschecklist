import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PrismaClient, type Organization, type Unit, type User } from '@prisma/client';
import { v7 as uuidv7 } from 'uuid';
import { SchedulesService } from './schedules.service';
import { AuditService } from '../audit/audit.service';
import type { PrismaService } from '../../common/prisma/prisma.service';

const prisma = new PrismaClient();
const svc = new SchedulesService(
  prisma as unknown as PrismaService,
  new AuditService(prisma as unknown as PrismaService),
);

let org: Organization;
let admin: User;
let unit: Unit;
let templateId: string;

beforeAll(async () => {
  org = await prisma.organization.create({
    data: { name: 'Agenda Teste', slug: `agd-${uuidv7().slice(0, 8)}` },
  });
  admin = await prisma.user.create({
    data: { organizationId: org.id, name: 'Admin', role: 'admin', status: 'active' },
  });
  unit = await prisma.unit.create({
    data: { organizationId: org.id, name: 'Loja', timezone: 'America/Sao_Paulo' },
  });
  const template = await prisma.template.create({
    data: { organizationId: org.id, createdBy: admin.id },
  });
  const version = await prisma.templateVersion.create({
    data: { templateId: template.id, version: 1, name: 'Abertura', createdBy: admin.id },
  });
  await prisma.template.update({ where: { id: template.id }, data: { currentVersionId: version.id } });
  templateId = template.id;
});

afterAll(async () => {
  await prisma.schedule.deleteMany({ where: { organizationId: org.id } });
  await prisma.auditLog.deleteMany({ where: { organizationId: org.id } });
  await prisma.template.updateMany({ where: { organizationId: org.id }, data: { currentVersionId: null } });
  const tpls = await prisma.template.findMany({ where: { organizationId: org.id }, select: { id: true } });
  const ids = tpls.map((t) => t.id);
  await prisma.templateVersion.deleteMany({ where: { templateId: { in: ids } } });
  await prisma.template.deleteMany({ where: { organizationId: org.id } });
  await prisma.unit.deleteMany({ where: { organizationId: org.id } });
  await prisma.user.deleteMany({ where: { organizationId: org.id } });
  await prisma.organization.deleteMany({ where: { id: org.id } });
  await prisma.$disconnect();
});

describe('SchedulesService (S03.1, RN-D01–D03)', () => {
  it('cria agendamento e prevê as próximas ocorrências no fuso da unidade', async () => {
    const schedule = await svc.create(org.id, admin.id, {
      templateId,
      unitId: unit.id,
      sectorId: null,
      recurrence: {
        type: 'daily',
        occurrences: [{ label: 'Abertura', window: { start: '06:00', end: '09:00' } }],
        pauseDates: [],
      },
      toleranceMinutes: 240,
      assigneeConfig: { anyOperator: true, sectorIds: [], roles: [], userIds: [] },
    });
    expect(schedule.windowStartTime).toBe('06:00');
    expect(schedule.active).toBe(true);

    const occ = await svc.preview(org.id, schedule.id, 3);
    expect(occ.length).toBeGreaterThanOrEqual(2);
    // ordenado e no futuro
    expect(occ[0]!.windowOpensAt.getTime()).toBeGreaterThanOrEqual(Date.now() - 1000);
    // 06:00 em São Paulo (UTC-3) → minuto 0, hora 09 em UTC
    expect(occ[0]!.windowOpensAt.getUTCHours()).toBe(9);
    // auditoria registrou a criação
    const audit = await prisma.auditLog.findFirst({
      where: { entityType: 'schedule', entityId: schedule.id, action: 'schedule.create' },
    });
    expect(audit).not.toBeNull();
  });

  it('desativar interrompe a geração (RN-B04)', async () => {
    const schedule = await svc.create(org.id, admin.id, {
      templateId,
      unitId: unit.id,
      sectorId: null,
      recurrence: {
        type: 'weekly',
        weekdays: [1, 3, 5],
        occurrences: [{ label: 'X', window: { start: '08:00', end: '10:00' } }],
        pauseDates: [],
      },
      toleranceMinutes: 60,
      assigneeConfig: { anyOperator: true, sectorIds: [], roles: [], userIds: [] },
    });
    const off = await svc.deactivate(org.id, schedule.id);
    expect(off.active).toBe(false);
  });
});
