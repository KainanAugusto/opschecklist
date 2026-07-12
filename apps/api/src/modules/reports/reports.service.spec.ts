import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PrismaClient, type Organization, type Unit, type User } from '@prisma/client';
import { v7 as uuidv7 } from 'uuid';
import { ReportsService } from './reports.service';
import { AuditService } from '../audit/audit.service';
import { StorageService } from '../files/storage.service';
import type { PrismaService } from '../../common/prisma/prisma.service';

/**
 * Relatórios PDF (E06/S06.3) contra o Postgres real: export de execução com
 * hash SHA-256 estável (NFR-07), assinatura embutida, e o limiar do assíncrono
 * (>50 execuções → `pending` → job `report-sweeper` gera e notifica com link).
 */

const prisma = new PrismaClient();
const storage = new StorageService();
const audit = new AuditService(prisma as unknown as PrismaService);
const service = new ReportsService(prisma as unknown as PrismaService, storage, audit);

// PNG 1x1 válido — exercita o caminho de embutir imagem (assinatura).
const PNG_1x1 = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64',
);

let org: Organization;
let admin: User;
let unit: Unit;
let bigUnit: Unit;
let versionId: string;
let execWithSig: string;

beforeAll(async () => {
  org = await prisma.organization.create({
    data: { name: 'Relatórios Teste', slug: `rep-${uuidv7().slice(0, 8)}` },
  });
  admin = await prisma.user.create({
    data: { organizationId: org.id, name: 'Auditor', role: 'admin', status: 'active' },
  });
  unit = await prisma.unit.create({
    data: { organizationId: org.id, name: 'Loja', timezone: 'UTC' },
  });
  bigUnit = await prisma.unit.create({
    data: { organizationId: org.id, name: 'Central', timezone: 'UTC' },
  });
  const template = await prisma.template.create({
    data: { organizationId: org.id, createdBy: admin.id },
  });
  const version = await prisma.templateVersion.create({
    data: { templateId: template.id, version: 1, name: 'Abertura da Cozinha', createdBy: admin.id },
  });
  versionId = version.id;
  const item = await prisma.templateItem.create({
    data: {
      templateVersionId: version.id,
      position: 0,
      type: 'number',
      label: 'Temperatura da câmara',
      critical: true,
      config: { unit: '°C', min: 0, max: 5 },
    },
  });

  // Assinatura real no storage → chave com /signatures/ para o detalhe reconhecer.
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
  execWithSig = exec.id;
  await prisma.answer.create({
    data: {
      executionId: exec.id,
      templateItemId: item.id,
      value: 4,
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
  await prisma.templateItem.deleteMany({ where: { templateVersionId: versionId } });
  await prisma.template.updateMany({
    where: { organizationId: org.id },
    data: { currentVersionId: null },
  });
  await prisma.templateVersion.deleteMany({ where: { id: versionId } });
  await prisma.template.deleteMany({ where: { organizationId: org.id } });
  await prisma.unit.deleteMany({ where: { organizationId: org.id } });
  await prisma.user.deleteMany({ where: { organizationId: org.id } });
  await prisma.organization.deleteMany({ where: { id: org.id } });
  await prisma.$disconnect();
});

describe('export de execução individual (S06.3, NFR-07)', () => {
  it('gera PDF com hash SHA-256 e permite download; hash é estável', async () => {
    const report = await service.exportExecution(org.id, admin.id, execWithSig);
    expect(report).not.toBeNull();
    expect(report!.status).toBe('ready');
    expect(report!.contentHash).toMatch(/^[a-f0-9]{64}$/);
    expect(report!.download).toBe(`/reports/${report!.id}/download`);

    const file = await service.download(org.id, report!.id);
    expect(file).not.toBeNull();
    expect(file!.buffer.subarray(0, 4).toString('latin1')).toBe('%PDF'); // é um PDF real
    expect(file!.contentHash).toBe(report!.contentHash);

    // Mesmo conteúdo → mesmo hash (verificável, NFR-07).
    const again = await service.exportExecution(org.id, admin.id, execWithSig);
    expect(again!.contentHash).toBe(report!.contentHash);

    // Auditado (RN-J01).
    const audited = await prisma.auditLog.findMany({
      where: { organizationId: org.id, action: 'report.exported' },
    });
    expect(audited.length).toBeGreaterThanOrEqual(1);
  });

  it('execução inexistente → null', async () => {
    const none = await service.exportExecution(org.id, admin.id, uuidv7());
    expect(none).toBeNull();
  });
});

describe('export de histórico (S06.3)', () => {
  it('≤50 execuções → geração síncrona (ready na hora)', async () => {
    const report = await service.exportHistory(
      org.id,
      admin.id,
      { userId: admin.id, role: 'admin' },
      { from: '2026-07-01', to: '2026-07-31', unitIds: [unit.id] },
    );
    expect(report.status).toBe('ready');
    expect(report.count).toBe(1); // só a execução concluída da Loja
    const file = await service.download(org.id, report.id);
    expect(file!.buffer.subarray(0, 4).toString('latin1')).toBe('%PDF');
  });

  it('>50 execuções → assíncrono (pending) e o sweeper gera + notifica com link', async () => {
    // 51 registros concluídos numa unidade dedicada.
    await prisma.execution.createMany({
      data: Array.from({ length: 51 }, () => ({
        organizationId: org.id,
        unitId: bigUnit.id,
        templateVersionId: versionId,
        status: 'completed' as const,
        scheduledDate: new Date('2026-07-10'),
        windowOpensAt: new Date('2026-07-10T08:00:00Z'),
        windowClosesAt: new Date('2026-07-10T09:00:00Z'),
        expiresAt: new Date('2026-07-10T10:00:00Z'),
        clientUuid: uuidv7(),
      })),
    });

    const report = await service.exportHistory(
      org.id,
      admin.id,
      { userId: admin.id, role: 'admin' },
      { from: '2026-07-01', to: '2026-07-31', unitIds: [bigUnit.id] },
    );
    expect(report.status).toBe('pending');
    expect(report.count).toBe(51);
    expect(report.download).toBeNull();

    // O sweeper (job report-sweeper) processa os pendentes.
    const swept = await service.processPendingHistory();
    expect(swept.generated).toBeGreaterThanOrEqual(1);

    const done = await service.getReport(org.id, report.id);
    expect(done!.status).toBe('ready');
    expect(done!.download).toBe(`/reports/${report.id}/download`);

    // Link entregue por notificação (→ e-mail no job de entrega).
    const notif = await prisma.notification.findFirst({
      where: {
        userId: admin.id,
        type: 'report.ready',
        payload: { path: ['reportId'], equals: report.id },
      },
    });
    expect(notif).not.toBeNull();
  });
});
