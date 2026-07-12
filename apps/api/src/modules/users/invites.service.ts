import { ConflictException, GoneException, Injectable, NotFoundException } from '@nestjs/common';
import { createHash, randomBytes } from 'node:crypto';
import { hash } from '@node-rs/argon2';
import { RN } from '@opsck/shared';
import { Prisma, type User } from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import type { AcceptInviteDto, InviteDto } from './dto';

function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}
function expiryDate(): Date {
  return new Date(Date.now() + RN.invite.expiryDays * 24 * 60 * 60 * 1000);
}

@Injectable()
export class InvitesService {
  constructor(private readonly prisma: PrismaService) {}

  /** RN-A05 — cria convite; devolve o token bruto (irá por e-mail no S7). */
  async create(
    orgId: string,
    dto: InviteDto,
  ): Promise<{ id: string; token: string; expiresAt: Date }> {
    const existing = await this.prisma.user.findFirst({
      where: { organizationId: orgId, email: dto.email },
    });
    if (existing) {
      throw new ConflictException({
        type: 'email_taken',
        title: 'E-mail já pertence a um usuário da organização',
      });
    }
    await this.assertUnitsInOrg(orgId, dto.unitIds);

    const token = randomBytes(32).toString('hex');
    const invite = await this.prisma.invite.create({
      data: {
        organizationId: orgId,
        email: dto.email,
        role: dto.role,
        unitIds: dto.unitIds,
        tokenHash: hashToken(token),
        expiresAt: expiryDate(),
      },
    });
    // TODO(S7): enviar o link com o token pelo módulo de notificações (SES/Mailpit).
    return { id: invite.id, token, expiresAt: invite.expiresAt };
  }

  /** RN-A05 — reenvio: novo token e nova validade. */
  async resend(
    orgId: string,
    inviteId: string,
  ): Promise<{ id: string; token: string; expiresAt: Date }> {
    const invite = await this.prisma.invite.findFirst({
      where: { id: inviteId, organizationId: orgId },
    });
    if (!invite)
      throw new NotFoundException({ type: 'not_found', title: 'Convite não encontrado' });
    if (invite.acceptedAt) {
      throw new ConflictException({ type: 'already_accepted', title: 'Convite já aceito' });
    }
    const token = randomBytes(32).toString('hex');
    const updated = await this.prisma.invite.update({
      where: { id: invite.id },
      data: { tokenHash: hashToken(token), expiresAt: expiryDate() },
    });
    return { id: updated.id, token, expiresAt: updated.expiresAt };
  }

  /** Aceite (público): cria o usuário ativo e vincula às unidades do convite. */
  async accept(dto: AcceptInviteDto): Promise<User> {
    const invite = await this.prisma.invite.findFirst({
      where: { tokenHash: hashToken(dto.token) },
    });
    if (!invite || invite.acceptedAt) {
      throw new NotFoundException({ type: 'invalid_invite', title: 'Convite inválido' });
    }
    if (invite.expiresAt < new Date()) {
      throw new GoneException({ type: 'invite_expired', title: 'Convite expirado' });
    }

    const passwordHash = await hash(dto.password);
    try {
      return await this.prisma.$transaction(async (tx) => {
        const user = await tx.user.create({
          data: {
            organizationId: invite.organizationId,
            name: dto.name,
            email: invite.email,
            passwordHash,
            role: invite.role,
            status: 'active',
          },
        });
        for (const unitId of invite.unitIds) {
          await tx.userUnit.create({ data: { userId: user.id, unitId } });
        }
        await tx.invite.update({ where: { id: invite.id }, data: { acceptedAt: new Date() } });
        return user;
      });
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        throw new ConflictException({
          type: 'email_taken',
          title: 'E-mail já pertence a um usuário da organização',
        });
      }
      throw err;
    }
  }

  list(orgId: string) {
    return this.prisma.invite.findMany({
      where: { organizationId: orgId, acceptedAt: null },
      select: {
        id: true,
        email: true,
        role: true,
        unitIds: true,
        expiresAt: true,
        createdAt: true,
      },
      orderBy: { createdAt: 'desc' },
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
