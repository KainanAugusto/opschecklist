import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { PrismaClient } from '@prisma/client';
import { v7 as uuidv7 } from 'uuid';
import { OnboardingService } from './onboarding.service';
import { AuditService } from '../audit/audit.service';
import type { PrismaService } from '../../common/prisma/prisma.service';

/**
 * Onboarding (S01.2) contra o Postgres real: progresso derivado dos dados
 * (unidade/checklist/agendamento), conclusão pelo critério de aceite, pular
 * (dismiss) e a métrica de ativação (doc 01 §110: ≥1 checklist + ≥1 agendamento
 * + execução concluída por não-admin em 7 dias).
 */

const prisma = new PrismaClient();
const audit = new AuditService(prisma as unknown as PrismaService);
const service = new OnboardingService(prisma as unknown as PrismaService, audit);

let orgId: string;
let adminId: string;
let unitId: string;

beforeEach(async () => {
  const org = await prisma.organization.create({
    data: { name: 'Onboarding Teste', slug: `onb-${uuidv7().slice(0, 8)}` },
  });
  orgId = org.id;
  const admin = await prisma.user.create({
    data: { organizationId: orgId, name: 'Admin', role: 'admin', status: 'active' },
  });
  adminId = admin.id;
  const unit = await prisma.unit.create({
    data: { organizationId: orgId, name: 'Loja', timezone: 'UTC' },
  });
  unitId = unit.id;
});

afterEach(async () => {
  await prisma.execution.deleteMany({ where: { organizationId: orgId } });
  await prisma.schedule.deleteMany({ where: { organizationId: orgId } });
  await prisma.templatePublication.deleteMany({ where: { unitId } });
  await prisma.template.updateMany({
    where: { organizationId: orgId },
    data: { currentVersionId: null },
  });
  const tpls = await prisma.template.findMany({
    where: { organizationId: orgId },
    select: { id: true },
  });
  await prisma.templateVersion.deleteMany({ where: { templateId: { in: tpls.map((t) => t.id) } } });
  await prisma.template.deleteMany({ where: { organizationId: orgId } });
  await prisma.sector.deleteMany({ where: { unitId } });
  await prisma.auditLog.deleteMany({ where: { organizationId: orgId } });
  await prisma.unit.deleteMany({ where: { organizationId: orgId } });
  await prisma.user.deleteMany({ where: { organizationId: orgId } });
  await prisma.organization.deleteMany({ where: { id: orgId } });
});

async function publishTemplate() {
  const template = await prisma.template.create({
    data: { organizationId: orgId, createdBy: adminId },
  });
  const version = await prisma.templateVersion.create({
    data: { templateId: template.id, version: 1, name: 'Abertura', createdBy: adminId },
  });
  await prisma.template.update({
    where: { id: template.id },
    data: { currentVersionId: version.id },
  });
  await prisma.templatePublication.create({ data: { templateId: template.id, unitId } });
  return { templateId: template.id, versionId: version.id };
}

async function activeSchedule(templateId: string) {
  return prisma.schedule.create({
    data: {
      organizationId: orgId,
      templateId,
      unitId,
      recurrence: {
        type: 'daily',
        occurrences: [{ label: 'Abertura', window: { start: '08:00', end: '09:00' } }],
        pauseDates: [],
      },
      windowStartTime: '08:00',
      windowEndTime: '09:00',
      assigneeConfig: { anyOperator: true, sectorIds: [], roles: [], userIds: [] },
      active: true,
    },
  });
}

describe('progresso derivado (S01.2)', () => {
  it('org recém-criada: só a unidade está pronta; não concluído', async () => {
    const s = await service.getStatus(orgId);
    expect(s.steps.unit.done).toBe(true);
    expect(s.steps.template.done).toBe(false);
    expect(s.steps.schedule.done).toBe(false);
    expect(s.completed).toBe(false);
    expect(s.dismissed).toBe(false);
  });

  it('conclui ao ter checklist publicado + agendamento ativo', async () => {
    const { templateId, versionId } = await publishTemplate();
    await activeSchedule(templateId);
    void versionId;
    const s = await service.getStatus(orgId);
    expect(s.steps.template.done).toBe(true);
    expect(s.steps.schedule.done).toBe(true);
    expect(s.completed).toBe(true);
  });

  it('setor criado marca o passo (opcional) de setores', async () => {
    await prisma.sector.create({ data: { unitId, name: 'Cozinha', position: 0 } });
    const s = await service.getStatus(orgId);
    expect(s.steps.sectors.done).toBe(true);
  });
});

describe('métrica de ativação (doc 01 §110)', () => {
  it('só ativa com checklist + agendamento + execução de não-admin em 7 dias', async () => {
    const { templateId, versionId } = await publishTemplate();
    await activeSchedule(templateId);

    // Ainda sem execução de não-admin → não ativado.
    let s = await service.getStatus(orgId);
    expect(s.activation.hasChecklist).toBe(true);
    expect(s.activation.hasSchedule).toBe(true);
    expect(s.activation.hasNonAdminCompletion).toBe(false);
    expect(s.activation.activated).toBe(false);

    // Operador conclui uma execução → ativado.
    const operator = await prisma.user.create({
      data: { organizationId: orgId, name: 'Op', role: 'operator', status: 'active' },
    });
    await prisma.execution.create({
      data: {
        organizationId: orgId,
        unitId,
        templateVersionId: versionId,
        status: 'completed',
        completedBy: operator.id,
        completedAt: new Date(),
        scheduledDate: new Date(),
        windowOpensAt: new Date(),
        windowClosesAt: new Date(),
        expiresAt: new Date(),
        clientUuid: uuidv7(),
      },
    });
    s = await service.getStatus(orgId);
    expect(s.activation.hasNonAdminCompletion).toBe(true);
    expect(s.activation.activated).toBe(true);
  });

  it('execução concluída pelo próprio admin não ativa', async () => {
    const { templateId, versionId } = await publishTemplate();
    await activeSchedule(templateId);
    await prisma.execution.create({
      data: {
        organizationId: orgId,
        unitId,
        templateVersionId: versionId,
        status: 'completed',
        completedBy: adminId,
        completedAt: new Date(),
        scheduledDate: new Date(),
        windowOpensAt: new Date(),
        windowClosesAt: new Date(),
        expiresAt: new Date(),
        clientUuid: uuidv7(),
      },
    });
    const s = await service.getStatus(orgId);
    expect(s.activation.hasNonAdminCompletion).toBe(false);
    expect(s.activation.activated).toBe(false);
  });
});

describe('pular (dismiss)', () => {
  it('marca dismissed e persiste em settings', async () => {
    await service.dismiss(orgId, adminId);
    const s = await service.getStatus(orgId);
    expect(s.dismissed).toBe(true);
  });
});
