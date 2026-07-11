import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PrismaClient, type Organization, type User } from '@prisma/client';
import { v7 as uuidv7 } from 'uuid';
import { TemplatesService } from './templates.service';
import type { PrismaService } from '../../common/prisma/prisma.service';

const prisma = new PrismaClient();
const svc = new TemplatesService(prisma as unknown as PrismaService);

let org: Organization;
let admin: User;
let templateId: string;

beforeAll(async () => {
  org = await prisma.organization.create({
    data: { name: 'Templates Teste', slug: `tpl-${uuidv7().slice(0, 8)}` },
  });
  admin = await prisma.user.create({
    data: { organizationId: org.id, name: 'Admin', role: 'admin', status: 'active' },
  });
});

afterAll(async () => {
  await prisma.template.updateMany({ where: { organizationId: org.id }, data: { currentVersionId: null } });
  const tpls = await prisma.template.findMany({ where: { organizationId: org.id }, select: { id: true } });
  const ids = tpls.map((t) => t.id);
  await prisma.templateItem.deleteMany({ where: { templateVersion: { templateId: { in: ids } } } });
  await prisma.templateVersion.deleteMany({ where: { templateId: { in: ids } } });
  await prisma.template.deleteMany({ where: { organizationId: org.id } });
  await prisma.user.deleteMany({ where: { organizationId: org.id } });
  await prisma.organization.deleteMany({ where: { id: org.id } });
  await prisma.$disconnect();
});

describe('Templates — criar / arquivar / duplicar (S02.4, RN-C06)', () => {
  it('cria template já com a versão 1 e itens', async () => {
    const t = await svc.create(org.id, admin.id, {
      name: 'Abertura',
      items: [
        { type: 'yes_no', label: 'Luzes ligadas', critical: false, config: {} },
        { type: 'number', label: 'Freezer', critical: true, config: { min: -18, max: -14, unit: '°C' } },
      ],
    });
    templateId = t.id;
    expect(t.currentVersion?.name).toBe('Abertura');
    expect(t.currentVersion?.version).toBe(1);

    const items = await prisma.templateItem.count({
      where: { templateVersion: { templateId: t.id } },
    });
    expect(items).toBe(2);
  });

  it('arquiva (RN-C06) e é idempotente', async () => {
    const a = await svc.archive(org.id, templateId);
    expect(a.archivedAt).not.toBeNull();
    const again = await svc.archive(org.id, templateId);
    expect(again.archivedAt).not.toBeNull();
  });

  it('duplica como novo template editável, com "(cópia)" e sem arquivamento', async () => {
    const d = await svc.duplicate(org.id, admin.id, templateId);
    expect(d.id).not.toBe(templateId);
    expect(d.currentVersion?.name).toBe('Abertura (cópia)');
    expect(d.archivedAt).toBeNull();

    const items = await prisma.templateItem.count({
      where: { templateVersion: { templateId: d.id } },
    });
    expect(items).toBe(2);
  });
});
