import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { Role } from '@opsck/shared';
import { PrismaService } from '../../common/prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import type { AssignIssueDto, CancelIssueDto, OpenIssueDto, ResolveIssueDto } from './dto';

type Tx = Prisma.TransactionClient;

/** Política de foto ao resolver (RN-G05), lida de `organizations.settings`. */
type ResolvePhotoMode = 'critical' | 'always' | 'never';

interface Viewer {
  userId: string;
  role: Role;
}

interface IssueFilters {
  status?: string;
  severity?: string;
  unitId?: string;
  overdue?: boolean;
  mine?: boolean;
}

const OPEN_STATES = ['open', 'in_progress'] as const;

/**
 * Não-conformidades (E05, RN-G). Uma NC nasce vinculada ao item de origem e às
 * suas evidências; percorre `aberta → em_tratamento → resolvida → verificada`
 * (ou `cancelada`), com quatro-olhos na verificação (RN-G06). NC crítica de item
 * reprovado é aberta automaticamente na conclusão da execução (RN-G01), e NCs
 * vencidas escalam por notificação (RN-G07). Administração é online (RN-E07).
 */
@Injectable()
export class IssuesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  /**
   * RN-G01/G02 — na conclusão da execução, abre uma NC crítica por item crítico
   * reprovado, vinculada ao item e suas evidências. Roda na MESMA transação da
   * conclusão (idempotente: não duplica se a NC do par execução×item já existe).
   */
  async createAutoIssues(
    tx: Tx,
    params: { executionId: string; orgId: string; unitId: string; actorId: string },
  ): Promise<number> {
    const failedCritical = await tx.answer.findMany({
      where: {
        executionId: params.executionId,
        result: 'fail',
        templateItem: { critical: true },
      },
      select: { id: true, templateItem: { select: { label: true } } },
    });

    let created = 0;
    for (const a of failedCritical) {
      const existing = await tx.issue.findFirst({
        where: { executionId: params.executionId, answerId: a.id },
        select: { id: true },
      });
      if (existing) continue;

      const issue = await tx.issue.create({
        data: {
          organizationId: params.orgId,
          unitId: params.unitId,
          executionId: params.executionId,
          answerId: a.id,
          severity: 'critical',
          status: 'open',
          title: a.templateItem.label,
        },
      });
      await tx.issueEvent.create({
        data: { issueId: issue.id, type: 'opened', actorId: params.actorId },
      });
      await this.notifyManagers(tx, params.orgId, 'issue.created', {
        issueId: issue.id,
        title: issue.title,
        severity: 'critical',
      });
      await this.audit.record(
        {
          orgId: params.orgId,
          actorId: params.actorId,
          action: 'issue.opened',
          entityType: 'issue',
          entityId: issue.id,
          diff: { auto: true, answerId: a.id },
        },
        tx,
      );
      created++;
    }
    return created;
  }

  /** Abertura manual (RN-G01) — item não-crítico ou NC avulsa pelo Gestor. */
  async open(orgId: string, actorId: string, dto: OpenIssueDto) {
    const unit = await this.prisma.unit.findFirst({
      where: { id: dto.unitId, organizationId: orgId },
      select: { id: true },
    });
    if (!unit) throw new NotFoundException({ type: 'unit_not_found', title: 'Unidade inexistente' });

    return this.prisma.$transaction(async (tx) => {
      const issue = await tx.issue.create({
        data: {
          organizationId: orgId,
          unitId: dto.unitId,
          executionId: dto.executionId ?? null,
          answerId: dto.answerId ?? null,
          severity: dto.severity,
          status: 'open',
          title: dto.title,
          description: dto.description ?? null,
        },
      });
      await tx.issueEvent.create({ data: { issueId: issue.id, type: 'opened', actorId } });
      await this.notifyManagers(tx, orgId, 'issue.created', {
        issueId: issue.id,
        title: issue.title,
        severity: issue.severity,
      });
      await this.audit.record(
        { orgId, actorId, action: 'issue.opened', entityType: 'issue', entityId: issue.id },
        tx,
      );
      return issue;
    });
  }

  /** Lista NCs. Operador vê só as suas ("minhas NCs", RN-G04 fila do operador). */
  async list(orgId: string, viewer: Viewer, filters: IssueFilters) {
    const now = new Date();
    const where: Prisma.IssueWhereInput = { organizationId: orgId };
    if (viewer.role === 'operator' || filters.mine) where.assignedTo = viewer.userId;
    if (filters.status) where.status = filters.status as Prisma.IssueWhereInput['status'];
    if (filters.severity) where.severity = filters.severity as Prisma.IssueWhereInput['severity'];
    if (filters.unitId) where.unitId = filters.unitId;
    if (filters.overdue) {
      where.dueAt = { lt: now };
      where.status = { in: [...OPEN_STATES] };
    }

    const issues = await this.prisma.issue.findMany({
      where,
      orderBy: [{ severity: 'asc' }, { dueAt: { sort: 'asc', nulls: 'last' } }, { createdAt: 'desc' }],
      take: 200,
      include: {
        unit: { select: { id: true, name: true } },
        assignedUser: { select: { id: true, name: true } },
      },
    });
    return issues.map((i) => this.toRow(i, now));
  }

  async getDetail(orgId: string, id: string) {
    const issue = await this.prisma.issue.findFirst({
      where: { id, organizationId: orgId },
      include: {
        unit: { select: { id: true, name: true } },
        assignedUser: { select: { id: true, name: true } },
        resolvedByUser: { select: { id: true, name: true } },
        verifiedByUser: { select: { id: true, name: true } },
        execution: { select: { id: true } },
        answer: {
          select: {
            note: true,
            templateItem: { select: { label: true } },
            photos: { select: { id: true, s3Key: true }, where: { uploadedAt: { not: null } } },
          },
        },
        events: {
          orderBy: { createdAt: 'asc' },
          include: { actorUser: { select: { name: true } } },
        },
      },
    });
    if (!issue) throw new NotFoundException({ type: 'not_found', title: 'NC não encontrada' });
    return issue;
  }

  /** RN-G04 — Gestor define responsável e prazo; abre o tratamento. */
  async assign(orgId: string, actorId: string, id: string, dto: AssignIssueDto) {
    const issue = await this.mustFindOpen(orgId, id);
    const assignee = await this.prisma.user.findFirst({
      where: { id: dto.assignedTo, organizationId: orgId, status: 'active' },
      select: { id: true },
    });
    if (!assignee) {
      throw new NotFoundException({ type: 'assignee_not_found', title: 'Responsável inválido' });
    }

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.issue.update({
        where: { id },
        data: {
          assignedTo: dto.assignedTo,
          dueAt: new Date(dto.dueAt),
          status: issue.status === 'open' ? 'in_progress' : issue.status,
        },
      });
      await tx.issueEvent.create({ data: { issueId: id, type: 'assigned', actorId } });
      await this.notifyUser(tx, dto.assignedTo, 'issue.assigned', {
        issueId: id,
        title: issue.title,
      });
      await this.audit.record(
        {
          orgId,
          actorId,
          action: 'issue.assigned',
          entityType: 'issue',
          entityId: id,
          diff: { assignedTo: dto.assignedTo, dueAt: dto.dueAt },
        },
        tx,
      );
      return updated;
    });
  }

  /** RN-G05 — resolver exige ação descrita; foto conforme política da organização. */
  async resolve(orgId: string, actorId: string, id: string, dto: ResolveIssueDto) {
    const issue = await this.mustFindOpen(orgId, id);
    const org = await this.prisma.organization.findUniqueOrThrow({
      where: { id: orgId },
      select: { settings: true },
    });
    const mode = this.resolvePhotoMode(org.settings);
    const photoRequired = mode === 'always' || (mode === 'critical' && issue.severity === 'critical');
    if (photoRequired && dto.photoS3Keys.length === 0) {
      throw new BadRequestException({
        type: 'photo_required',
        title: 'Evidência fotográfica é obrigatória para resolver esta NC',
      });
    }

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.issue.update({
        where: { id },
        data: { status: 'resolved', resolvedBy: actorId, resolvedAt: new Date() },
      });
      await tx.issueEvent.create({
        data: { issueId: id, type: 'resolved', actorId, note: dto.note, photoS3Keys: dto.photoS3Keys },
      });
      await this.notifyManagers(tx, orgId, 'issue.resolved', { issueId: id, title: issue.title });
      await this.audit.record(
        { orgId, actorId, action: 'issue.resolved', entityType: 'issue', entityId: id },
        tx,
      );
      return updated;
    });
  }

  /** RN-G06 — verificar exige usuário diferente de quem resolveu (quatro-olhos). */
  async verify(orgId: string, actorId: string, id: string) {
    const issue = await this.prisma.issue.findFirst({ where: { id, organizationId: orgId } });
    if (!issue) throw new NotFoundException({ type: 'not_found', title: 'NC não encontrada' });
    if (issue.status !== 'resolved') {
      throw new ConflictException({ type: 'not_resolved', title: 'A NC precisa estar resolvida' });
    }
    if (issue.resolvedBy === actorId) {
      const activeUsers = await this.prisma.user.count({
        where: { organizationId: orgId, status: 'active' },
      });
      if (activeUsers > 1) {
        throw new ForbiddenException({
          type: 'four_eyes',
          title: 'A verificação exige um usuário diferente de quem resolveu',
        });
      }
    }

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.issue.update({
        where: { id },
        data: { status: 'verified', verifiedBy: actorId, verifiedAt: new Date() },
      });
      await tx.issueEvent.create({ data: { issueId: id, type: 'verified', actorId } });
      await this.audit.record(
        { orgId, actorId, action: 'issue.verified', entityType: 'issue', entityId: id },
        tx,
      );
      return updated;
    });
  }

  /** RN-G03 — cancelar com justificativa obrigatória (Gestor). */
  async cancel(orgId: string, actorId: string, id: string, dto: CancelIssueDto) {
    const issue = await this.prisma.issue.findFirst({ where: { id, organizationId: orgId } });
    if (!issue) throw new NotFoundException({ type: 'not_found', title: 'NC não encontrada' });
    if (issue.status === 'verified' || issue.status === 'cancelled') {
      throw new ConflictException({ type: 'issue_closed', title: 'NC já encerrada' });
    }

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.issue.update({
        where: { id },
        data: { status: 'cancelled', cancelReason: dto.reason },
      });
      await tx.issueEvent.create({
        data: { issueId: id, type: 'cancelled', actorId, note: dto.reason },
      });
      await this.audit.record(
        {
          orgId,
          actorId,
          action: 'issue.cancelled',
          entityType: 'issue',
          entityId: id,
          diff: { reason: dto.reason },
        },
        tx,
      );
      return updated;
    });
  }

  /**
   * RN-G07 — NC vencida (prazo estourado sem resolução) notifica responsável e
   * Gestor uma vez. Idempotente: não re-notifica (dedup pela própria notificação
   * `issue.overdue` já existente). Chamado pelo job diário de escalonamento.
   */
  async escalateOverdue(now: Date = new Date()): Promise<number> {
    const overdue = await this.prisma.issue.findMany({
      where: { dueAt: { lt: now }, status: { in: [...OPEN_STATES] } },
      select: { id: true, organizationId: true, assignedTo: true, title: true },
    });

    let notified = 0;
    for (const iss of overdue) {
      const already = await this.prisma.notification.findFirst({
        where: { type: 'issue.overdue', payload: { path: ['issueId'], equals: iss.id } },
        select: { id: true },
      });
      if (already) continue;

      await this.prisma.$transaction(async (tx) => {
        const recipients = new Set<string>();
        if (iss.assignedTo) recipients.add(iss.assignedTo);
        const managers = await tx.user.findMany({
          where: {
            organizationId: iss.organizationId,
            role: { in: ['admin', 'manager'] },
            status: 'active',
          },
          select: { id: true },
        });
        managers.forEach((m) => recipients.add(m.id));
        if (recipients.size > 0) {
          await tx.notification.createMany({
            data: [...recipients].map((userId) => ({
              userId,
              type: 'issue.overdue',
              payload: { issueId: iss.id, title: iss.title } as Prisma.InputJsonValue,
            })),
          });
        }
        await this.audit.record(
          {
            orgId: iss.organizationId,
            actorId: null,
            action: 'issue.overdue',
            entityType: 'issue',
            entityId: iss.id,
          },
          tx,
        );
      });
      notified++;
    }
    return notified;
  }

  // — helpers —

  private async mustFindOpen(orgId: string, id: string) {
    const issue = await this.prisma.issue.findFirst({ where: { id, organizationId: orgId } });
    if (!issue) throw new NotFoundException({ type: 'not_found', title: 'NC não encontrada' });
    if (!OPEN_STATES.includes(issue.status as (typeof OPEN_STATES)[number])) {
      throw new ConflictException({ type: 'invalid_state', title: 'NC não está em aberto' });
    }
    return issue;
  }

  private resolvePhotoMode(settings: Prisma.JsonValue): ResolvePhotoMode {
    const parsed =
      settings && typeof settings === 'object' && !Array.isArray(settings)
        ? (settings as Record<string, unknown>).issueResolvePhoto
        : undefined;
    return parsed === 'always' || parsed === 'never' ? parsed : 'critical';
  }

  private async notifyManagers(
    tx: Tx,
    orgId: string,
    type: string,
    payload: Prisma.InputJsonValue,
  ): Promise<void> {
    const managers = await tx.user.findMany({
      where: { organizationId: orgId, role: { in: ['admin', 'manager'] }, status: 'active' },
      select: { id: true },
    });
    if (managers.length === 0) return;
    await tx.notification.createMany({
      data: managers.map((m) => ({ userId: m.id, type, payload })),
    });
  }

  private async notifyUser(
    tx: Tx,
    userId: string,
    type: string,
    payload: Prisma.InputJsonValue,
  ): Promise<void> {
    await tx.notification.create({ data: { userId, type, payload } });
  }

  private toRow(
    i: Prisma.IssueGetPayload<{
      include: { unit: { select: { id: true; name: true } }; assignedUser: { select: { id: true; name: true } } };
    }>,
    now: Date,
  ) {
    const overdue =
      i.dueAt != null &&
      i.dueAt < now &&
      OPEN_STATES.includes(i.status as (typeof OPEN_STATES)[number]);
    return {
      id: i.id,
      severity: i.severity,
      status: i.status,
      title: i.title,
      unit: { id: i.unit.id, name: i.unit.name },
      assignedTo: i.assignedUser ? { id: i.assignedUser.id, name: i.assignedUser.name } : null,
      dueAt: i.dueAt?.toISOString() ?? null,
      overdue,
      createdAt: i.createdAt.toISOString(),
    };
  }
}
