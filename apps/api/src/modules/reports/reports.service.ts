import { Injectable, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { executionConformity, type Role } from '@opsck/shared';
import { PrismaService } from '../../common/prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { StorageService } from '../files/storage.service';
import {
  buildExecutionPdf,
  buildHistoryPdf,
  type ExecutionPdfItem,
  type HistoryPdfRow,
  type PdfImageInput,
} from './pdf';

interface Viewer {
  userId: string;
  role: Role;
}

export interface HistoryFilters {
  from?: string;
  to?: string;
  unitIds?: string[];
  sectorId?: string;
}

/** Acima disto a geração vira assíncrona com link por e-mail (S06.3). */
const ASYNC_THRESHOLD = 50;
/** Registros do histórico = execuções que viraram prova (RN-D06). */
const RECORD_STATUSES: Prisma.ExecutionWhereInput['status'] = {
  in: ['completed', 'completed_late', 'missed'],
};

/**
 * Relatórios em PDF (E06/S06.3). Exporta execução individual e histórico do
 * período com identidade da organização, fotos, assinatura e **hash SHA-256 no
 * rodapé** (NFR-07). Geração síncrona para exec única e históricos pequenos;
 * assíncrona (job) quando >50 execuções, com link entregue por notificação/
 * e-mail (reusa E07). Todo export é auditado (RN-J01). Administração online.
 */
@Injectable()
export class ReportsService {
  private readonly logger = new Logger(ReportsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly audit: AuditService,
  ) {}

  // ————————————————————————————— Execução individual —————————————————————————————

  async exportExecution(orgId: string, actorId: string, executionId: string) {
    const data = await this.loadExecutionData(orgId, executionId);
    if (!data) return null;

    const { bytes, contentHash } = await buildExecutionPdf(data.pdf);
    const stored = await this.storage.putBytes(`${orgId}/reports`, 'pdf', Buffer.from(bytes));
    const filename = `execucao-${executionId.slice(0, 8)}.pdf`;

    const report = await this.prisma.report.create({
      data: {
        organizationId: orgId,
        requestedBy: actorId,
        kind: 'execution',
        status: 'ready',
        params: { executionId } as Prisma.InputJsonValue,
        storageKey: stored.key,
        contentHash,
        filename,
        count: 1,
        completedAt: new Date(),
      },
    });
    await this.audit.record({
      orgId,
      actorId,
      action: 'report.exported',
      entityType: 'execution',
      entityId: executionId,
      diff: { reportId: report.id, contentHash },
    });
    return this.toSummary(report);
  }

  // —————————————————————————————————— Histórico ——————————————————————————————————

  async exportHistory(orgId: string, actorId: string, viewer: Viewer, filters: HistoryFilters) {
    const unitIds = await this.scopedUnitIds(orgId, viewer, filters.unitIds);
    const params = { ...filters, unitIds };
    const count = await this.prisma.execution.count({
      where: this.historyWhere(orgId, params),
    });

    const report = await this.prisma.report.create({
      data: {
        organizationId: orgId,
        requestedBy: actorId,
        kind: 'history',
        status: 'pending',
        params: params as unknown as Prisma.InputJsonValue,
        count,
      },
    });

    if (count > ASYNC_THRESHOLD) {
      // Assíncrono: fica `pending` e o job `report-sweeper` (1min) gera e notifica
      // com link por e-mail (S06.3). Durável: sobrevive a restart (não é fila em
      // memória — o próprio estado no banco é a fila).
      await this.audit.record({
        orgId,
        actorId,
        action: 'report.requested',
        entityType: 'report',
        entityId: report.id,
        diff: { count, async: true },
      });
      return this.toSummary(report);
    }

    // Síncrono: gera na hora.
    const ready = await this.generateHistory(report.id);
    await this.audit.record({
      orgId,
      actorId,
      action: 'report.exported',
      entityType: 'report',
      entityId: report.id,
      diff: { count, contentHash: ready?.contentHash },
    });
    return ready ?? this.toSummary(report);
  }

  /**
   * Gera o PDF do histórico de um Report `pending` e o marca `ready`. Chamado
   * inline (≤50) ou pelo job `report-history` (>50). Idempotente: se já estiver
   * pronto, não regenera.
   */
  async generateHistory(reportId: string) {
    const report = await this.prisma.report.findUnique({ where: { id: reportId } });
    if (!report || report.kind !== 'history') return null;
    if (report.status === 'ready' && report.storageKey) return this.toSummary(report);

    try {
      const params = report.params as unknown as HistoryFilters;
      const org = await this.prisma.organization.findUniqueOrThrow({
        where: { id: report.organizationId },
        select: { name: true },
      });
      const rows = await this.loadHistoryRows(report.organizationId, params);
      const { from, to } = this.resolvePeriod(params);
      const { bytes, contentHash } = await buildHistoryPdf({
        orgName: org.name,
        period: { from, to },
        rows,
        generatedAt: new Date().toISOString(),
      });
      const stored = await this.storage.putBytes(
        `${report.organizationId}/reports`,
        'pdf',
        Buffer.from(bytes),
      );
      const filename = `historico-${from}-${to}.pdf`;

      const updated = await this.prisma.report.update({
        where: { id: reportId },
        data: {
          status: 'ready',
          storageKey: stored.key,
          contentHash,
          filename,
          count: rows.length,
          completedAt: new Date(),
        },
      });

      // Só notifica no caminho assíncrono (>50) — o síncrono já devolve o link.
      if (report.count > ASYNC_THRESHOLD) {
        await this.prisma.notification.create({
          data: {
            userId: report.requestedBy,
            type: 'report.ready',
            payload: { reportId, filename, count: rows.length } as Prisma.InputJsonValue,
          },
        });
      }
      return this.toSummary(updated);
    } catch (err) {
      this.logger.error(`Falha ao gerar relatório ${reportId}: ${(err as Error).message}`);
      await this.prisma.report.update({ where: { id: reportId }, data: { status: 'failed' } });
      return null;
    }
  }

  /**
   * Varre relatórios de histórico ainda `pending` (os assíncronos >50) e os gera.
   * Chamado pelo job `report-sweeper` (1min). Idempotente e tolerante a restart:
   * a fila é o próprio estado no banco.
   */
  async processPendingHistory(limit = 5): Promise<{ generated: number }> {
    const pending = await this.prisma.report.findMany({
      where: { kind: 'history', status: 'pending' },
      orderBy: { createdAt: 'asc' },
      take: limit,
      select: { id: true },
    });
    let generated = 0;
    for (const r of pending) {
      const done = await this.generateHistory(r.id);
      if (done) generated++;
    }
    return { generated };
  }

  // ————————————————————————————————— Consulta —————————————————————————————————

  async list(orgId: string) {
    const rows = await this.prisma.report.findMany({
      where: { organizationId: orgId },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
    return rows.map((r) => this.toSummary(r));
  }

  async getReport(orgId: string, id: string) {
    const report = await this.prisma.report.findFirst({ where: { id, organizationId: orgId } });
    return report ? this.toSummary(report) : null;
  }

  /** Bytes do artefato para download (PDF ou ZIP), escopo por organização. */
  async download(orgId: string, id: string) {
    const report = await this.prisma.report.findFirst({ where: { id, organizationId: orgId } });
    if (!report || report.status !== 'ready' || !report.storageKey) return null;
    const buffer = await this.storage.get(report.storageKey);
    const filename = report.filename ?? `${id}.pdf`;
    const contentType = filename.endsWith('.zip') ? 'application/zip' : 'application/pdf';
    return { buffer, filename, contentHash: report.contentHash, contentType };
  }

  // ————————————————————————————————— helpers —————————————————————————————————

  private async scopedUnitIds(orgId: string, viewer: Viewer, requested?: string[]) {
    const where: Prisma.UnitWhereInput = { organizationId: orgId, active: true };
    if (viewer.role !== 'admin') where.userUnits = { some: { userId: viewer.userId } };
    if (requested?.length) where.id = { in: requested };
    const units = await this.prisma.unit.findMany({ where, select: { id: true } });
    return units.map((u) => u.id);
  }

  private historyWhere(orgId: string, params: HistoryFilters): Prisma.ExecutionWhereInput {
    const { from, to } = this.resolvePeriod(params);
    return {
      organizationId: orgId,
      status: RECORD_STATUSES,
      unitId: params.unitIds?.length ? { in: params.unitIds } : undefined,
      scheduledDate: { gte: dateOnly(from), lte: dateOnly(to) },
      ...(params.sectorId ? { schedule: { sectorId: params.sectorId } } : {}),
    };
  }

  private async loadHistoryRows(orgId: string, params: HistoryFilters): Promise<HistoryPdfRow[]> {
    const execs = await this.prisma.execution.findMany({
      where: this.historyWhere(orgId, params),
      orderBy: [{ scheduledDate: 'desc' }, { windowClosesAt: 'desc' }],
      select: {
        status: true,
        occurrenceLabel: true,
        scheduledDate: true,
        unit: { select: { name: true } },
        templateVersion: { select: { name: true } },
        answers: { select: { result: true, templateItem: { select: { type: true } } } },
      },
    });
    return execs.map((e) => ({
      unitName: e.unit.name,
      templateName: e.templateVersion.name,
      occurrenceLabel: e.occurrenceLabel,
      status: e.status,
      conformity: executionConformity(
        e.answers.map((a) => ({ type: a.templateItem.type, result: a.result })),
      ),
      scheduledDate: e.scheduledDate.toISOString().slice(0, 10),
    }));
  }

  private async loadExecutionData(orgId: string, executionId: string) {
    const e = await this.prisma.execution.findFirst({
      where: { id: executionId, organizationId: orgId },
      include: {
        organization: { select: { name: true } },
        unit: { select: { name: true } },
        completedByUser: { select: { name: true } },
        templateVersion: {
          select: {
            name: true,
            items: {
              orderBy: { position: 'asc' },
              select: {
                id: true,
                position: true,
                type: true,
                label: true,
                critical: true,
                config: true,
              },
            },
          },
        },
        answers: {
          select: {
            templateItemId: true,
            value: true,
            result: true,
            note: true,
            photos: {
              where: { uploadedAt: { not: null } },
              orderBy: { createdAt: 'asc' },
              select: { s3Key: true },
            },
          },
        },
      },
    });
    if (!e) return null;

    const answerByItem = new Map(e.answers.map((a) => [a.templateItemId, a]));
    const items: ExecutionPdfItem[] = [];
    for (const it of e.templateVersion.items) {
      const a = answerByItem.get(it.id);
      const photos: PdfImageInput[] = [];
      if (a) {
        for (const ph of a.photos) {
          const img = await this.readImage(ph.s3Key);
          if (img) photos.push(img);
        }
      }
      items.push({
        position: it.position,
        label: it.label,
        critical: it.critical,
        result: a?.result ?? null,
        valueText: a ? renderItemValue(it.type, it.config, a.value) : '',
        note: a?.note ?? null,
        photos,
      });
    }

    const signature =
      e.signatureS3Key && e.signatureS3Key.includes('/signatures/')
        ? await this.readImage(e.signatureS3Key)
        : null;

    return {
      pdf: {
        orgName: e.organization.name,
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
      },
    };
  }

  private async readImage(key: string): Promise<PdfImageInput | null> {
    try {
      const bytes = await this.storage.get(key);
      const ext = key.split('.').pop()?.toLowerCase() ?? '';
      return { bytes, ext };
    } catch {
      return null; // evidência ausente no storage não derruba o relatório
    }
  }

  private resolvePeriod(params: HistoryFilters): { from: string; to: string } {
    const to = params.to ?? new Date().toISOString().slice(0, 10);
    const from =
      params.from ??
      new Date(new Date(`${to}T00:00:00.000Z`).getTime() - 29 * 24 * 60 * 60 * 1000)
        .toISOString()
        .slice(0, 10);
    return { from, to };
  }

  private toSummary(r: {
    id: string;
    kind: string;
    status: string;
    filename: string | null;
    contentHash: string | null;
    count: number;
    createdAt: Date;
    completedAt: Date | null;
  }) {
    return {
      id: r.id,
      kind: r.kind,
      status: r.status,
      filename: r.filename,
      contentHash: r.contentHash,
      count: r.count,
      createdAt: r.createdAt.toISOString(),
      completedAt: r.completedAt?.toISOString() ?? null,
      download: r.status === 'ready' ? `/reports/${r.id}/download` : null,
    };
  }
}

const dateOnly = (ymd: string): Date => new Date(`${ymd}T00:00:00.000Z`);

/** Texto do valor de uma resposta para o PDF (espelha o detalhe do registro). */
function renderItemValue(type: string, config: Prisma.JsonValue, value: Prisma.JsonValue): string {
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
    case 'photo':
      return '';
    default:
      return '—';
  }
}
