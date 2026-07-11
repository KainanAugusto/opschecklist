import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PrismaClient, type Organization, type Unit, type User } from '@prisma/client';
import { v7 as uuidv7 } from 'uuid';
import { TemplatesService } from './templates.service';
import { AuditService } from '../audit/audit.service';
import type { PrismaService } from '../../common/prisma/prisma.service';

const prisma = new PrismaClient();
const svc = new TemplatesService(
  prisma as unknown as PrismaService,
  new AuditService(prisma as unknown as PrismaService),
);

let org: Organization;
let admin: User;
let unit: Unit;
let templateId: string;

beforeAll(async () => {
  org = await prisma.organization.create({
    data: { name: 'Templates Teste', slug: `tpl-${uuidv7().slice(0, 8)}` },
  });
  admin = await prisma.user.create({
    data: { organizationId: org.id, name: 'Admin', role: 'admin', status: 'active' },
  });
  unit = await prisma.unit.create({
    data: { organizationId: org.id, name: 'Loja 1', timezone: 'America/Sao_Paulo' },
  });
});

afterAll(async () => {
  await prisma.auditLog.deleteMany({ where: { organizationId: org.id } });
  await prisma.template.updateMany({ where: { organizationId: org.id }, data: { currentVersionId: null } });
  const tpls = await prisma.template.findMany({ where: { organizationId: org.id }, select: { id: true } });
  const ids = tpls.map((t) => t.id);
  await prisma.templatePublication.deleteMany({ where: { templateId: { in: ids } } });
  await prisma.templateItem.deleteMany({ where: { templateVersion: { templateId: { in: ids } } } });
  await prisma.templateVersion.deleteMany({ where: { templateId: { in: ids } } });
  await prisma.template.deleteMany({ where: { organizationId: org.id } });
  await prisma.unit.deleteMany({ where: { organizationId: org.id } });
  await prisma.user.deleteMany({ where: { organizationId: org.id } });
  await prisma.organization.deleteMany({ where: { id: org.id } });
  await prisma.$disconnect();
});

describe('Templates — S02.1/S02.2 (RN-C01/C05/C06)', () => {
  it('cria template já com a versão 1 e itens (+ auditoria)', async () => {
    const t = await svc.create(org.id, admin.id, {
      name: 'Abertura',
      items: [
        { type: 'yes_no', label: 'Luzes ligadas', critical: false, config: {} },
        { type: 'number', label: 'Freezer', critical: true, config: { min: -18, max: -14, unit: '°C' } },
      ],
    });
    templateId = t.id;
    expect(t.currentVersion?.version).toBe(1);

    const created = await prisma.auditLog.findFirst({
      where: { entityType: 'template', entityId: t.id, action: 'template.create' },
    });
    expect(created).not.toBeNull();
  });

  it('nova versão (RN-C05) vira a corrente e preserva o histórico + diff na auditoria', async () => {
    const v2 = await svc.createVersion(org.id, admin.id, templateId, {
      name: 'Abertura',
      items: [
        { type: 'yes_no', label: 'Luzes ligadas', critical: false, config: {} },
        { type: 'yes_no', label: 'Portas destrancadas', critical: false, config: {} },
      ],
    });
    expect(v2.currentVersion?.version).toBe(2);

    // as duas versões coexistem (histórico nunca muda retroativamente).
    const versions = await prisma.templateVersion.count({ where: { templateId } });
    expect(versions).toBe(2);

    const audit = await prisma.auditLog.findFirst({
      where: { entityType: 'template', entityId: templateId, action: 'template.version' },
    });
    const diff = audit?.diff as { to: number; added: string[]; removed: string[] } | undefined;
    expect(diff?.to).toBe(2);
    expect(diff?.added).toContain('Portas destrancadas');
    expect(diff?.removed).toContain('Freezer');
  });

  it('publica em unidade (RN-C01)', async () => {
    const t = await svc.publish(org.id, admin.id, templateId, {
      publications: [{ unitId: unit.id }],
    });
    expect(t.publications).toHaveLength(1);
    expect(t.publications[0]?.unitId).toBe(unit.id);
  });

  it('duplica como novo template com "(cópia)"', async () => {
    const d = await svc.duplicate(org.id, admin.id, templateId);
    expect(d.id).not.toBe(templateId);
    expect(d.currentVersion?.name).toBe('Abertura (cópia)');
  });

  it('arquiva (RN-C06) e bloqueia nova versão em template arquivado', async () => {
    const a = await svc.archive(org.id, admin.id, templateId);
    expect(a.archivedAt).not.toBeNull();

    let rejected = false;
    try {
      await svc.createVersion(org.id, admin.id, templateId, {
        name: 'x',
        items: [{ type: 'text', label: 'obs', critical: false, config: {} }],
      });
    } catch (err) {
      rejected = (err as { response?: { type?: string } }).response?.type === 'archived';
    }
    expect(rejected).toBe(true);
  });
});
