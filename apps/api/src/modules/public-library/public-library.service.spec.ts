import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PrismaClient, type Organization, type User } from '@prisma/client';
import { v7 as uuidv7 } from 'uuid';
import { PublicLibraryService } from './public-library.service';
import { AuditService } from '../audit/audit.service';
import type { PrismaService } from '../../common/prisma/prisma.service';

const prisma = new PrismaClient();
const svc = new PublicLibraryService(
  prisma as unknown as PrismaService,
  new AuditService(prisma as unknown as PrismaService),
);

let org: Organization;
let admin: User;
let publicId: string;

beforeAll(async () => {
  org = await prisma.organization.create({
    data: { name: 'Lib Teste', slug: `lib-${uuidv7().slice(0, 8)}` },
  });
  admin = await prisma.user.create({
    data: { organizationId: org.id, name: 'Admin', role: 'admin', status: 'active' },
  });
  const pub = await prisma.publicTemplate.create({
    data: {
      segment: 'restaurante',
      slug: `test-lib-${uuidv7().slice(0, 8)}`,
      locale: 'pt-BR',
      title: 'Teste Abertura',
      description: 'desc',
      published: true,
      items: [
        { label: 'Bancadas limpas', type: 'yes_no', critical: true },
        { label: 'Temperatura', type: 'number', config: { min: 0, max: 5, unit: '°C' } },
        { label: 'Foto', type: 'photo' },
      ],
    },
  });
  publicId = pub.id;
});

afterAll(async () => {
  await prisma.template.updateMany({ where: { organizationId: org.id }, data: { currentVersionId: null } });
  await prisma.template.deleteMany({ where: { organizationId: org.id } }); // cascata: versões + itens
  await prisma.auditLog.deleteMany({ where: { organizationId: org.id } });
  await prisma.publicTemplate.deleteMany({ where: { id: publicId } });
  await prisma.user.deleteMany({ where: { id: admin.id } });
  await prisma.organization.deleteMany({ where: { id: org.id } });
  await prisma.$disconnect();
});

describe('Importar da biblioteca (S02.3)', () => {
  it('copia o modelo público para a org como template editável v1 + auditoria', async () => {
    const res = await svc.importToOrg(org.id, admin.id, publicId);
    if ('error' in res) throw new Error('não esperava erro');

    const tpl = await prisma.template.findUniqueOrThrow({
      where: { id: res.templateId },
      include: { currentVersion: { include: { items: { orderBy: { position: 'asc' } } } } },
    });
    expect(tpl.organizationId).toBe(org.id);
    expect(tpl.currentVersion?.name).toBe('Teste Abertura');
    expect(tpl.currentVersion?.version).toBe(1);
    expect(tpl.currentVersion?.items).toHaveLength(3);
    expect(tpl.currentVersion?.items[0]!.critical).toBe(true);

    // Config normalizada com os defaults do tipo (número mantém a faixa).
    const num = tpl.currentVersion!.items.find((i) => i.type === 'number');
    expect((num!.config as Record<string, unknown>).max).toBe(5);

    const audit = await prisma.auditLog.findMany({
      where: { organizationId: org.id, action: 'template.import' },
    });
    expect(audit).toHaveLength(1);
  });

  it('modelo inexistente → erro tratado', async () => {
    const res = await svc.importToOrg(org.id, admin.id, uuidv7());
    expect('error' in res && res.error).toBe('not_found');
  });
});
