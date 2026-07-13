import { Injectable, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import JSZip from 'jszip';
import { PrismaService } from '../../common/prisma/prisma.service';
import { StorageService } from '../files/storage.service';
import { buildExecutionPdf, type ExecutionPdfItem, type PdfImageInput } from '../reports/pdf';

/**
 * Montagem do ZIP de export completo da conta (S10.1, RN-J02): `data.json` com o
 * dump estruturado + `evidence/` com fotos e assinaturas + `executions/` com um
 * PDF por execução concluída. Roda no job `account-export-sweeper` (assíncrono),
 * reusando o modelo `Report` como fila durável e o `/reports/:id/download`.
 */
@Injectable()
export class AccountExportService {
  private readonly logger = new Logger(AccountExportService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
  ) {}

  /** Gera os exports de conta ainda `pending` (job de 1min). */
  async processPending(limit = 3): Promise<{ generated: number }> {
    const pending = await this.prisma.report.findMany({
      where: { kind: 'account_export', status: 'pending' },
      orderBy: { createdAt: 'asc' },
      take: limit,
      select: { id: true },
    });
    let generated = 0;
    for (const r of pending) {
      if (await this.generate(r.id)) generated++;
    }
    return { generated };
  }

  /** Gera um export específico e o marca `ready` (idempotente). */
  async generate(reportId: string): Promise<boolean> {
    const report = await this.prisma.report.findUnique({ where: { id: reportId } });
    if (!report || report.kind !== 'account_export') return false;
    if (report.status === 'ready' && report.storageKey) return true;

    try {
      const zip = await this.buildZip(report.organizationId);
      const stored = await this.storage.putBytes(`${report.organizationId}/exports`, 'zip', zip);
      const filename = `export-${report.organizationId.slice(0, 8)}.zip`;
      await this.prisma.report.update({
        where: { id: reportId },
        data: {
          status: 'ready',
          storageKey: stored.key,
          contentHash: stored.contentHash,
          filename,
          completedAt: new Date(),
        },
      });
      await this.prisma.notification.create({
        data: {
          userId: report.requestedBy,
          type: 'report.ready',
          payload: { reportId, filename } as Prisma.InputJsonValue,
        },
      });
      return true;
    } catch (err) {
      this.logger.error(`Falha no export ${reportId}: ${(err as Error).message}`);
      await this.prisma.report.update({ where: { id: reportId }, data: { status: 'failed' } });
      return false;
    }
  }

  private async buildZip(orgId: string): Promise<Buffer> {
    const zip = new JSZip();

    const org = await this.prisma.organization.findUniqueOrThrow({
      where: { id: orgId },
      include: {
        units: { include: { sectors: true } },
        users: {
          select: {
            id: true,
            name: true,
            email: true,
            role: true,
            status: true,
            pseudonymizedAt: true,
          },
        },
      },
    });
    const templates = await this.prisma.template.findMany({
      where: { organizationId: orgId },
      include: { versions: { include: { items: true } } },
    });
    const schedules = await this.prisma.schedule.findMany({ where: { organizationId: orgId } });
    const executions = await this.prisma.execution.findMany({
      where: { organizationId: orgId },
      include: {
        templateVersion: { select: { name: true, items: { orderBy: { position: 'asc' } } } },
        completedByUser: { select: { name: true } },
        unit: { select: { name: true } },
        answers: {
          include: {
            photos: true,
            templateItem: {
              select: { id: true, type: true, label: true, critical: true, config: true },
            },
          },
        },
      },
    });
    const issues = await this.prisma.issue.findMany({
      where: { organizationId: orgId },
      include: { events: true },
    });
    const auditLogs = await this.prisma.auditLog.findMany({
      where: { organizationId: orgId },
      orderBy: { createdAt: 'asc' },
    });

    // 1) Dump estruturado completo (portabilidade LGPD).
    zip.file(
      'data.json',
      JSON.stringify(
        {
          exportedAt: new Date().toISOString(),
          organization: org,
          templates,
          schedules,
          executions,
          issues,
          auditLogs,
        },
        null,
        2,
      ),
    );

    // 2) Evidências (fotos + assinaturas) e 3) PDFs por execução.
    const evidence = zip.folder('evidence');
    const pdfs = zip.folder('executions');
    const cache = new Map<string, PdfImageInput | null>();

    const readImage = async (key: string): Promise<PdfImageInput | null> => {
      if (cache.has(key)) return cache.get(key)!;
      let out: PdfImageInput | null = null;
      try {
        out = {
          bytes: await this.storage.get(key),
          ext: key.split('.').pop()?.toLowerCase() ?? '',
        };
      } catch {
        out = null;
      }
      cache.set(key, out);
      return out;
    };

    for (const e of executions) {
      // fotos + assinatura → evidence/
      for (const a of e.answers) {
        for (const ph of a.photos) {
          if (!ph.uploadedAt) continue;
          const img = await readImage(ph.s3Key);
          if (img && evidence) evidence.file(baseName(ph.s3Key), img.bytes);
        }
      }
      const sigKey =
        e.signatureS3Key && e.signatureS3Key.includes('/signatures/') ? e.signatureS3Key : null;
      const signature = sigKey ? await readImage(sigKey) : null;
      if (signature && evidence) evidence.file(baseName(sigKey!), signature.bytes);

      // PDF por execução concluída.
      if ((e.status === 'completed' || e.status === 'completed_late') && pdfs) {
        const answerByItem = new Map(e.answers.map((a) => [a.templateItemId, a]));
        const items: ExecutionPdfItem[] = [];
        for (const it of e.templateVersion.items) {
          const a = answerByItem.get(it.id);
          const photos: PdfImageInput[] = [];
          if (a)
            for (const ph of a.photos)
              if (ph.uploadedAt) {
                const img = await readImage(ph.s3Key);
                if (img) photos.push(img);
              }
          items.push({
            position: it.position,
            label: it.label,
            critical: it.critical,
            result: a?.result ?? null,
            valueText: a ? renderValue(it.type, it.config, a.value) : '',
            note: a?.note ?? null,
            photos,
          });
        }
        const { bytes } = await buildExecutionPdf({
          orgName: org.name,
          unitName: e.unit.name,
          templateName: e.templateVersion.name,
          occurrenceLabel: e.occurrenceLabel,
          status: e.status,
          isAdhoc: e.isAdhoc,
          completedBy: e.completedByUser?.name ?? null,
          completedAt: e.completedAt ? e.completedAt.toISOString() : null,
          lateSync: e.lateSync,
          signature,
          items,
          generatedAt: new Date().toISOString(),
        });
        pdfs.file(`${e.id}.pdf`, Buffer.from(bytes));
      }
    }

    return zip.generateAsync({ type: 'nodebuffer' });
  }
}

const baseName = (key: string): string => key.split('/').pop() ?? key;

/** Texto do valor de uma resposta (espelha o render do detalhe/relatório). */
function renderValue(type: string, config: Prisma.JsonValue, value: Prisma.JsonValue): string {
  const cfg = (config ?? {}) as Record<string, unknown>;
  switch (type) {
    case 'yes_no':
      return value === true ? 'Sim' : value === false ? 'Não' : '—';
    case 'choice': {
      const options = Array.isArray(cfg.options)
        ? (cfg.options as Array<{ id: string; label: string }>)
        : [];
      const ids = Array.isArray(value) ? (value as string[]) : [];
      return ids.map((v) => options.find((o) => o.id === v)?.label ?? v).join(', ') || '—';
    }
    case 'number':
      return `${String(value ?? '—')}${typeof cfg.unit === 'string' ? ` ${cfg.unit}` : ''}`;
    case 'text':
      return typeof value === 'string' ? value : '—';
    default:
      return '';
  }
}
