import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { hash, verify } from '@node-rs/argon2';
import type { User } from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import type { PinOperatorDto, UpdateUserDto } from './dto';

@Injectable()
export class UsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  /** Equipe da organização com os vínculos de unidade (RN-A04). */
  list(orgId: string) {
    return this.prisma.user.findMany({
      where: { organizationId: orgId },
      include: { userUnits: { select: { unitId: true } } },
      orderBy: { createdAt: 'asc' },
    });
  }

  /** RN-A06 — operador por PIN, único por unidade. */
  async createPinOperator(orgId: string, dto: PinOperatorDto): Promise<User> {
    const unit = await this.prisma.unit.findFirst({
      where: { id: dto.unitId, organizationId: orgId },
    });
    if (!unit)
      throw new NotFoundException({ type: 'unit_not_found', title: 'Unidade inexistente' });

    // PIN é hasheado; garantimos unicidade comparando com os operadores da unidade.
    const operators = await this.prisma.user.findMany({
      where: {
        organizationId: orgId,
        role: 'operator',
        pinHash: { not: null },
        userUnits: { some: { unitId: dto.unitId } },
      },
    });
    for (const op of operators) {
      if (op.pinHash && (await verify(op.pinHash, dto.pin))) {
        throw new ConflictException({ type: 'pin_taken', title: 'PIN já usado nesta unidade' });
      }
    }

    const pinHash = await hash(dto.pin);
    return this.prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          organizationId: orgId,
          name: dto.name,
          role: 'operator',
          pinHash,
          status: 'active',
        },
      });
      await tx.userUnit.create({ data: { userId: user.id, unitId: dto.unitId } });
      return user;
    });
  }

  /** Atualiza papel/status/vínculos, protegendo o último Admin (RN-A03). */
  async update(orgId: string, userId: string, dto: UpdateUserDto): Promise<User> {
    const target = await this.prisma.user.findFirst({
      where: { id: userId, organizationId: orgId },
    });
    if (!target)
      throw new NotFoundException({ type: 'not_found', title: 'Usuário não encontrado' });

    const demotesLastAdmin =
      target.role === 'admin' &&
      ((dto.role != null && dto.role !== 'admin') || dto.status === 'inactive');
    if (demotesLastAdmin) {
      const activeAdmins = await this.prisma.user.count({
        where: { organizationId: orgId, role: 'admin', status: 'active' },
      });
      if (activeAdmins <= 1) {
        throw new ForbiddenException({
          type: 'last_admin',
          title: 'A organização precisa de ao menos um Admin ativo',
        });
      }
    }

    if (dto.unitIds) await this.assertUnitsInOrg(orgId, dto.unitIds);

    return this.prisma.$transaction(async (tx) => {
      const user = await tx.user.update({
        where: { id: userId },
        data: { name: dto.name, role: dto.role, status: dto.status },
      });
      if (dto.unitIds) {
        await tx.userUnit.deleteMany({ where: { userId } });
        for (const unitId of dto.unitIds) {
          await tx.userUnit.create({ data: { userId, unitId } });
        }
      }
      return user;
    });
  }

  /**
   * RN-J04 — direito de eliminação de ex-funcionário: pseudonimiza os dados
   * pessoais (nome→"Operador removido #N", e-mail e credenciais removidos,
   * assinaturas desvinculadas) preservando a integridade do histórico — as
   * execuções continuam, sem identificar o titular. Nunca deixa a org sem Admin
   * ativo (RN-A03).
   */
  async pseudonymize(orgId: string, actorId: string, userId: string): Promise<User> {
    const target = await this.prisma.user.findFirst({
      where: { id: userId, organizationId: orgId },
    });
    if (!target)
      throw new NotFoundException({ type: 'not_found', title: 'Usuário não encontrado' });
    if (target.pseudonymizedAt) {
      throw new ConflictException({
        type: 'already_pseudonymized',
        title: 'Usuário já pseudonimizado',
      });
    }
    if (target.role === 'admin') {
      const activeAdmins = await this.prisma.user.count({
        where: { organizationId: orgId, role: 'admin', status: 'active' },
      });
      if (activeAdmins <= 1) {
        throw new ForbiddenException({
          type: 'last_admin',
          title: 'A organização precisa de ao menos um Admin ativo',
        });
      }
    }

    const priorCount = await this.prisma.user.count({
      where: { organizationId: orgId, pseudonymizedAt: { not: null } },
    });
    const alias = `Operador removido #${priorCount + 1}`;

    return this.prisma.$transaction(async (tx) => {
      const user = await tx.user.update({
        where: { id: userId },
        data: {
          name: alias,
          email: null,
          passwordHash: null,
          pinHash: null,
          status: 'inactive',
          pseudonymizedAt: new Date(),
        },
      });
      // Desvincula as assinaturas (dado biométrico) das execuções do titular.
      await tx.execution.updateMany({
        where: { organizationId: orgId, completedBy: userId, signatureS3Key: { not: null } },
        data: { signatureS3Key: null },
      });
      await this.audit.record(
        {
          orgId,
          actorId,
          action: 'user.pseudonymized',
          entityType: 'user',
          entityId: userId,
          diff: { alias },
        },
        tx,
      );
      return user;
    });
  }

  private async assertUnitsInOrg(orgId: string, unitIds: string[]): Promise<void> {
    if (unitIds.length === 0) return;
    const count = await this.prisma.unit.count({
      where: { organizationId: orgId, id: { in: unitIds } },
    });
    if (count !== unitIds.length) {
      throw new NotFoundException({
        type: 'unit_not_found',
        title: 'Unidade inexistente na organização',
      });
    }
  }
}
