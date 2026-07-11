import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';

export interface AuditEntry {
  orgId: string;
  actorId?: string | null;
  action: string;
  entityType: string;
  entityId: string;
  diff?: Prisma.InputJsonValue;
  ip?: string | null;
}

/**
 * Trilha de auditoria append-only (RN-J01). `record` aceita um client de
 * transação para gravar atomicamente junto com a mutação auditada.
 */
@Injectable()
export class AuditService {
  constructor(private readonly prisma: PrismaService) {}

  async record(entry: AuditEntry, tx: Prisma.TransactionClient = this.prisma): Promise<void> {
    await tx.auditLog.create({
      data: {
        organizationId: entry.orgId,
        actorId: entry.actorId ?? null,
        action: entry.action,
        entityType: entry.entityType,
        entityId: entry.entityId,
        diff: entry.diff,
        ip: entry.ip ?? null,
      },
    });
  }

  list(orgId: string, entityType?: string, entityId?: string) {
    return this.prisma.auditLog.findMany({
      where: { organizationId: orgId, entityType, entityId },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
  }
}
