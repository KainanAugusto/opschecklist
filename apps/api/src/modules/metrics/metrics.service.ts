import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
  executionConformity,
  punctuality,
  unitPeriodConformity,
  type ConformityAnswer,
  type PeriodExecution,
  type Role,
} from '@opsck/shared';
import { PrismaService } from '../../common/prisma/prisma.service';

interface Viewer {
  userId: string;
  role: Role;
}

export interface MetricsFilters {
  /** Datas locais (YYYY-MM-DD) inclusivas; default = últimos 30 dias. */
  from?: string;
  to?: string;
  /** Restringe às unidades pedidas (intersectadas com as acessíveis, RN-A04). */
  unitIds?: string[];
  sectorId?: string;
}

export interface UnitMetrics {
  unitId: string;
  unitName: string;
  conformity: number | null;
  punctuality: number | null;
  completed: number;
  completedLate: number;
  missed: number;
  pending: number;
  total: number;
  openIssues: number;
  overdueIssues: number;
}

/** Uma execução do período com sua conformidade já calculada (drill-down S06.1). */
export interface ExecutionRow {
  id: string;
  template: string;
  occurrenceLabel: string | null;
  status: string;
  isAdhoc: boolean;
  conformity: number | null;
  scheduledDate: string;
  windowClosesAt: string;
}

type ExecWithAnswers = Prisma.ExecutionGetPayload<{
  select: {
    id: true;
    unitId: true;
    status: true;
    isAdhoc: true;
    occurrenceLabel: true;
    scheduledDate: true;
    windowClosesAt: true;
    templateVersion: { select: { name: true } };
    answers: { select: { result: true; templateItem: { select: { type: true } } } };
  };
}>;

/**
 * Painel e métricas consolidadas (E06/S06.1). Reusa as funções puras de
 * conformidade e pontualidade (RN-E10, doc 05 §9) sobre as execuções do período.
 * Escopo por organização e por unidades acessíveis ao papel (RN-A04): Admin vê
 * todas; Gestor só as unidades a que pertence. Administração é online (RN-E07).
 */
@Injectable()
export class MetricsService {
  constructor(private readonly prisma: PrismaService) {}

  /** Painel consolidado: totais da organização + quebra por unidade. */
  async overview(orgId: string, viewer: Viewer, filters: MetricsFilters) {
    const { from, to } = this.resolvePeriod(filters);
    const units = await this.scopedUnits(orgId, viewer, filters.unitIds);
    if (units.length === 0) {
      return { period: { from: iso(from), to: iso(to) }, totals: emptyTotals(), units: [] };
    }
    const unitIds = units.map((u) => u.id);
    const now = new Date();

    const executions = await this.loadExecutions(orgId, unitIds, from, to, filters.sectorId);
    const [openByUnit, overdueByUnit] = await Promise.all([
      this.issueCounts(orgId, unitIds, false, now),
      this.issueCounts(orgId, unitIds, true, now),
    ]);

    const byUnit = new Map<string, ExecWithAnswers[]>();
    for (const e of executions) {
      const list = byUnit.get(e.unitId) ?? [];
      list.push(e);
      byUnit.set(e.unitId, list);
    }

    const unitMetrics: UnitMetrics[] = units.map((u) => {
      const execs = byUnit.get(u.id) ?? [];
      const period = execs.map(toPeriodExecution);
      return {
        unitId: u.id,
        unitName: u.name,
        conformity: unitPeriodConformity(period),
        punctuality: punctuality(period),
        completed: count(execs, 'completed'),
        completedLate: count(execs, 'completed_late'),
        missed: count(execs, 'missed'),
        pending: execs.filter((e) => !isTerminal(e.status)).length,
        total: execs.length,
        openIssues: openByUnit.get(u.id) ?? 0,
        overdueIssues: overdueByUnit.get(u.id) ?? 0,
      };
    });

    return {
      period: { from: iso(from), to: iso(to) },
      totals: this.aggregate(executions, openByUnit, overdueByUnit),
      units: unitMetrics,
    };
  }

  /** Ranking de unidades por conformidade — pior primeiro (agir onde dói, S06.1). */
  async rankings(orgId: string, viewer: Viewer, filters: MetricsFilters) {
    const { units } = await this.overview(orgId, viewer, filters);
    const ranked = [...units].sort((a, b) => {
      // Unidades sem execução no período (conformity null) vão para o fim.
      if (a.conformity === null) return b.conformity === null ? 0 : 1;
      if (b.conformity === null) return -1;
      return a.conformity - b.conformity;
    });
    return { data: ranked };
  }

  /** Drill-down de uma unidade: KPIs + execuções do período (→ /registros/:id). */
  async unitDetail(orgId: string, viewer: Viewer, unitId: string, filters: MetricsFilters) {
    const units = await this.scopedUnits(orgId, viewer, [unitId]);
    const unit = units[0];
    if (!unit) return null;

    const { from, to } = this.resolvePeriod(filters);
    const now = new Date();
    const executions = await this.loadExecutions(orgId, [unitId], from, to, filters.sectorId);
    const [openByUnit, overdueByUnit] = await Promise.all([
      this.issueCounts(orgId, [unitId], false, now),
      this.issueCounts(orgId, [unitId], true, now),
    ]);
    const period = executions.map(toPeriodExecution);

    const rows: ExecutionRow[] = executions
      .slice()
      .sort((a, b) => b.windowClosesAt.getTime() - a.windowClosesAt.getTime())
      .map((e) => ({
        id: e.id,
        template: e.templateVersion.name,
        occurrenceLabel: e.occurrenceLabel,
        status: e.status,
        isAdhoc: e.isAdhoc,
        conformity: executionConformity(toAnswers(e)),
        scheduledDate: e.scheduledDate.toISOString().slice(0, 10),
        windowClosesAt: e.windowClosesAt.toISOString(),
      }));

    return {
      unit: { id: unit.id, name: unit.name },
      period: { from: iso(from), to: iso(to) },
      kpis: {
        conformity: unitPeriodConformity(period),
        punctuality: punctuality(period),
        completed: count(executions, 'completed'),
        completedLate: count(executions, 'completed_late'),
        missed: count(executions, 'missed'),
        pending: executions.filter((e) => !isTerminal(e.status)).length,
        total: executions.length,
        openIssues: openByUnit.get(unitId) ?? 0,
        overdueIssues: overdueByUnit.get(unitId) ?? 0,
      },
      executions: rows,
    };
  }

  // ————————————————————————————————— helpers —————————————————————————————————

  /** Unidades ativas acessíveis ao papel (RN-A04), intersectadas com o pedido. */
  private async scopedUnits(orgId: string, viewer: Viewer, requested?: string[]) {
    const where: Prisma.UnitWhereInput = { organizationId: orgId, active: true };
    if (viewer.role !== 'admin') {
      where.userUnits = { some: { userId: viewer.userId } };
    }
    if (requested?.length) where.id = { in: requested };
    return this.prisma.unit.findMany({
      where,
      select: { id: true, name: true },
      orderBy: { name: 'asc' },
    });
  }

  private loadExecutions(
    orgId: string,
    unitIds: string[],
    from: Date,
    to: Date,
    sectorId?: string,
  ): Promise<ExecWithAnswers[]> {
    return this.prisma.execution.findMany({
      where: {
        organizationId: orgId,
        unitId: { in: unitIds },
        scheduledDate: { gte: from, lte: to },
        ...(sectorId ? { schedule: { sectorId } } : {}),
      },
      select: {
        id: true,
        unitId: true,
        status: true,
        isAdhoc: true,
        occurrenceLabel: true,
        scheduledDate: true,
        windowClosesAt: true,
        templateVersion: { select: { name: true } },
        answers: { select: { result: true, templateItem: { select: { type: true } } } },
      },
    });
  }

  private async issueCounts(
    orgId: string,
    unitIds: string[],
    overdueOnly: boolean,
    now: Date,
  ): Promise<Map<string, number>> {
    const grouped = await this.prisma.issue.groupBy({
      by: ['unitId'],
      where: {
        organizationId: orgId,
        unitId: { in: unitIds },
        status: { in: ['open', 'in_progress'] },
        ...(overdueOnly ? { dueAt: { lt: now } } : {}),
      },
      _count: { _all: true },
    });
    return new Map(grouped.map((g) => [g.unitId, g._count._all]));
  }

  private aggregate(
    executions: ExecWithAnswers[],
    openByUnit: Map<string, number>,
    overdueByUnit: Map<string, number>,
  ) {
    const period = executions.map(toPeriodExecution);
    const sum = (m: Map<string, number>) => [...m.values()].reduce((a, b) => a + b, 0);
    return {
      conformity: unitPeriodConformity(period),
      punctuality: punctuality(period),
      completed: count(executions, 'completed'),
      completedLate: count(executions, 'completed_late'),
      missed: count(executions, 'missed'),
      pending: executions.filter((e) => !isTerminal(e.status)).length,
      total: executions.length,
      openIssues: sum(openByUnit),
      overdueIssues: sum(overdueByUnit),
    };
  }

  /** Período padrão = últimos 30 dias (datas locais tratadas como UTC midnight). */
  private resolvePeriod(filters: MetricsFilters): { from: Date; to: Date } {
    const to = filters.to ? dateOnly(filters.to) : dateOnly(new Date().toISOString().slice(0, 10));
    const from = filters.from
      ? dateOnly(filters.from)
      : new Date(to.getTime() - 29 * 24 * 60 * 60 * 1000);
    return { from, to };
  }
}

// — funções livres —

const isTerminal = (s: string) => s === 'completed' || s === 'completed_late' || s === 'missed';

const count = (execs: { status: string }[], status: string) =>
  execs.filter((e) => e.status === status).length;

function toAnswers(e: ExecWithAnswers): ConformityAnswer[] {
  return e.answers.map((a) => ({ type: a.templateItem.type, result: a.result }));
}

function toPeriodExecution(e: ExecWithAnswers): PeriodExecution {
  return { status: e.status, conformity: executionConformity(toAnswers(e)) };
}

function dateOnly(ymd: string): Date {
  return new Date(`${ymd}T00:00:00.000Z`);
}

const iso = (d: Date) => d.toISOString().slice(0, 10);

function emptyTotals() {
  return {
    conformity: null,
    punctuality: null,
    completed: 0,
    completedLate: 0,
    missed: 0,
    pending: 0,
    total: 0,
    openIssues: 0,
    overdueIssues: 0,
  };
}
