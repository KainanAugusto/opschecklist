import { BadRequestException, Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import { AuditService } from '../audit/audit.service';

/**
 * Conta e conformidade (E10, RN-J). Export completo (S10.1) via `Report`
 * assíncrono e exclusão de conta com dupla confirmação. A exclusão ARQUIVA
 * (não expurga): os dados ficam preservados por 12 meses (RN-J02) e um job
 * futuro faz o expurgo — a integridade do histórico é preservada até lá.
 */
@Injectable()
export class AccountService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  /** Solicita o export completo (ZIP): cria um `Report` que o sweeper processa. */
  async requestExport(orgId: string, actorId: string) {
    const report = await this.prisma.report.create({
      data: {
        organizationId: orgId,
        requestedBy: actorId,
        kind: 'account_export',
        status: 'pending',
      },
    });
    await this.audit.record({
      orgId,
      actorId,
      action: 'account.export_requested',
      entityType: 'organization',
      entityId: orgId,
      diff: { reportId: report.id },
    });
    return { id: report.id, status: report.status, download: null };
  }

  /**
   * Exclusão de conta (RN-J02) com dupla confirmação (o cliente exige digitar o
   * slug; o servidor reconfirma). Arquiva a organização (accountStatus=archived)
   * e marca a data do pedido — dados preservados por 12 meses.
   */
  async deleteAccount(orgId: string, actorId: string, confirmation: string) {
    const org = await this.prisma.organization.findUniqueOrThrow({
      where: { id: orgId },
      select: { slug: true, settings: true },
    });
    if (confirmation.trim() !== org.slug) {
      throw new BadRequestException({
        type: 'confirmation_mismatch',
        title: 'Confirmação inválida — digite o identificador da organização para excluir.',
      });
    }
    const settings = {
      ...((org.settings && typeof org.settings === 'object' && !Array.isArray(org.settings)
        ? org.settings
        : {}) as Record<string, unknown>),
      deletionRequestedAt: new Date().toISOString(),
    } as Prisma.InputJsonValue;

    await this.prisma.organization.update({
      where: { id: orgId },
      data: { accountStatus: 'archived', settings },
    });
    await this.audit.record({
      orgId,
      actorId,
      action: 'account.deletion_requested',
      entityType: 'organization',
      entityId: orgId,
    });
    return { ok: true, status: 'archived' as const };
  }
}
