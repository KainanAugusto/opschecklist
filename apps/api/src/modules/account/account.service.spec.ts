import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { BadRequestException } from '@nestjs/common';
import { PrismaClient, type Organization, type Unit, type User } from '@prisma/client';
import JSZip from 'jszip';
import { v7 as uuidv7 } from 'uuid';
import { AccountExportService } from './account-export.service';
import { AccountService } from './account.service';
import { AuditService } from '../audit/audit.service';
import { StorageService } from '../files/storage.service';
import type { PrismaService } from '../../common/prisma/prisma.service';

/**
 * Conta e conformidade (E10, RN-J) contra o Postgres real: export completo em
 * ZIP (JSON + PDFs + fotos, S10.1/RN-J02) e exclusão com dupla confirmação.
 */

const prisma = new PrismaClient();
const storage = new StorageService();
const audit = new AuditService(prisma as unknown as PrismaService);
const account = new AccountService(prisma as unknown as PrismaService, audit);
const exporter = new AccountExportService(prisma as unknown as PrismaService, storage);

const PNG_1x1 = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64',
);

let org: Organization;
let admin: User;
let unit: Unit;

beforeAll(async () => {
  org = await prisma.organization.create({
    data: { name: 'Conta Teste', slug: `acc-${uuidv7().slice(0, 8)}` },
  });
  admin = await prisma.user.create({
    data: { organizationId: org.id, name: 'Admin', role: 'admin', status: 'active' },
  });
  unit = await prisma.unit.create({
    data: { organizationId: org.id, name: 'Loja', timezone: 'UTC' },
  });
  const template = await prisma.template.create({
    data: { organizationId: org.id, createdBy: admin.id },
  });
  const version = await prisma.templateVersion.create({
    data: { templateId: template.id, version: 1, name: 'Abertura', createdBy: admin.id },
  });
  const item = await prisma.templateItem.create({
    data: {
      templateVersionId: version.id,
      position: 0,
      type: 'yes_no',
      label: 'Luzes',
      config: {},
    },
  });
  const sig = await storage.put(`${org.id}/signatures`, 'image/png', PNG_1x1);
  const exec = await prisma.execution.create({
    data: {
      organizationId: org.id,
      unitId: unit.id,
      templateVersionId: version.id,
      status: 'completed',
      completedBy: admin.id,
      completedAt: new Date('2026-07-10T08:30:00Z'),
      signatureS3Key: sig.key,
      scheduledDate: new Date('2026-07-10'),
      windowOpensAt: new Date('2026-07-10T08:00:00Z'),
      windowClosesAt: new Date('2026-07-10T09:00:00Z'),
      expiresAt: new Date('2026-07-10T10:00:00Z'),
      clientUuid: uuidv7(),
    },
  });
  await prisma.answer.create({
    data: {
      executionId: exec.id,
      templateItemId: item.id,
      value: true,
      result: 'pass',
      answeredBy: admin.id,
      deviceTime: new Date('2026-07-10T08:30:00Z'),
    },
  });
});

afterAll(async () => {
  await prisma.report.deleteMany({ where: { organizationId: org.id } });
  await prisma.notification.deleteMany({ where: { user: { organizationId: org.id } } });
  await prisma.answer.deleteMany({ where: { execution: { organizationId: org.id } } });
  await prisma.execution.deleteMany({ where: { organizationId: org.id } });
  await prisma.auditLog.deleteMany({ where: { organizationId: org.id } });
  const tpls = await prisma.template.findMany({
    where: { organizationId: org.id },
    select: { id: true },
  });
  await prisma.template.updateMany({
    where: { organizationId: org.id },
    data: { currentVersionId: null },
  });
  await prisma.templateItem.deleteMany({
    where: { templateVersion: { templateId: { in: tpls.map((t) => t.id) } } },
  });
  await prisma.templateVersion.deleteMany({ where: { templateId: { in: tpls.map((t) => t.id) } } });
  await prisma.template.deleteMany({ where: { organizationId: org.id } });
  await prisma.unit.deleteMany({ where: { organizationId: org.id } });
  await prisma.user.deleteMany({ where: { organizationId: org.id } });
  await prisma.organization.deleteMany({ where: { id: org.id } });
  await prisma.$disconnect();
});

describe('export completo (S10.1, RN-J02)', () => {
  it('cria um Report pendente e o sweeper gera o ZIP (JSON + PDFs + evidências)', async () => {
    const requested = await account.requestExport(org.id, admin.id);
    expect(requested.status).toBe('pending');

    const generated = await exporter.generate(requested.id);
    expect(generated).toBe(true);

    const report = await prisma.report.findUniqueOrThrow({ where: { id: requested.id } });
    expect(report.status).toBe('ready');
    expect(report.filename?.endsWith('.zip')).toBe(true);
    expect(report.storageKey).not.toBeNull();

    const buffer = await storage.get(report.storageKey!);
    expect(buffer.subarray(0, 2).toString('latin1')).toBe('PK'); // é um ZIP

    // Conteúdo: data.json com o dump + um PDF por execução concluída.
    const zip = await JSZip.loadAsync(buffer);
    expect(zip.file('data.json')).not.toBeNull();
    const dataJson = JSON.parse(await zip.file('data.json')!.async('string'));
    expect(dataJson.organization.name).toBe('Conta Teste');
    const pdfNames = Object.keys(zip.files).filter(
      (n) => n.startsWith('executions/') && n.endsWith('.pdf'),
    );
    expect(pdfNames.length).toBeGreaterThanOrEqual(1);
    const evidence = Object.keys(zip.files).filter((n) => n.startsWith('evidence/'));
    expect(evidence.length).toBeGreaterThanOrEqual(1); // a assinatura

    // Notifica o solicitante com o link (report.ready).
    const notif = await prisma.notification.findFirst({
      where: {
        userId: admin.id,
        type: 'report.ready',
        payload: { path: ['reportId'], equals: requested.id },
      },
    });
    expect(notif).not.toBeNull();
  });
});

describe('exclusão de conta (RN-J02)', () => {
  it('exige confirmação correta (slug) e arquiva a organização', async () => {
    await expect(account.deleteAccount(org.id, admin.id, 'errado')).rejects.toBeInstanceOf(
      BadRequestException,
    );

    const res = await account.deleteAccount(org.id, admin.id, org.slug);
    expect(res.status).toBe('archived');
    const updated = await prisma.organization.findUniqueOrThrow({ where: { id: org.id } });
    expect(updated.accountStatus).toBe('archived');
    expect((updated.settings as Record<string, unknown>).deletionRequestedAt).toBeTruthy();
  });
});
