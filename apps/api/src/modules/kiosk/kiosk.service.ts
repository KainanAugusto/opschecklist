import { randomBytes } from 'node:crypto';
import { Injectable, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { hash, verify } from '@node-rs/argon2';
import type { KioskDevice, User } from '@prisma/client';
import { RN } from '@opsck/shared';
import { PrismaService } from '../../common/prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import type { ProvisionDeviceDto, KioskLoginDto } from './dto';

export interface KioskLoginResult {
  operator: User;
  orgId: string;
  unitId: string;
  deviceId: string;
}

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Modo quiosque (RN-A07, S01.4). Um dispositivo é autenticado por um Gestor/Admin e
 * vinculado a uma unidade; nele, operadores entram por PIN (RN-A06). O vínculo do
 * dispositivo expira em 30 dias ou por revogação remota. A sessão do operador é
 * curta (access token de 15 min, sem refresh) — expira por inatividade e o cliente
 * a encerra ao concluir/abandonar o checklist.
 *
 * O token do dispositivo é `<deviceId>.<secret>`: guardamos só o hash argon2id do
 * secret (tokenHash), então nem o banco revela o token — e a revogação é real.
 */
@Injectable()
export class KioskService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  /** Provisiona um dispositivo; devolve o token UMA vez (não é recuperável depois). */
  async provision(
    orgId: string,
    actorId: string,
    dto: ProvisionDeviceDto,
  ): Promise<{ device: KioskDevice; token: string }> {
    const unit = await this.prisma.unit.findFirst({
      where: { id: dto.unitId, organizationId: orgId },
      select: { id: true },
    });
    if (!unit) throw new NotFoundException({ type: 'unit_not_found', title: 'Unidade inexistente' });

    const secret = randomBytes(24).toString('base64url');
    const tokenHash = await hash(secret);
    const expiresAt = new Date(Date.now() + RN.kiosk.deviceExpiryDays * DAY_MS);

    const device = await this.prisma.$transaction(async (tx) => {
      const created = await tx.kioskDevice.create({
        data: { unitId: dto.unitId, name: dto.name, tokenHash, createdBy: actorId, expiresAt },
      });
      await this.audit.record(
        {
          orgId,
          actorId,
          action: 'kiosk.provisioned',
          entityType: 'kiosk_device',
          entityId: created.id,
          diff: { unitId: dto.unitId, name: dto.name },
        },
        tx,
      );
      return created;
    });

    return { device, token: `${device.id}.${secret}` };
  }

  /** Dispositivos da organização, com status derivado (ativo/expirado/revogado). */
  async list(orgId: string) {
    const devices = await this.prisma.kioskDevice.findMany({
      where: { unit: { organizationId: orgId } },
      include: { unit: { select: { id: true, name: true } } },
      orderBy: { createdAt: 'desc' },
    });
    const now = new Date();
    return devices.map((d) => ({
      id: d.id,
      name: d.name,
      unit: { id: d.unit.id, name: d.unit.name },
      expiresAt: d.expiresAt.toISOString(),
      revokedAt: d.revokedAt?.toISOString() ?? null,
      status: d.revokedAt ? 'revoked' : d.expiresAt < now ? 'expired' : 'active',
    }));
  }

  /** Revogação remota (RN-A07) — idempotente. */
  async revoke(orgId: string, actorId: string, deviceId: string): Promise<{ revoked: boolean }> {
    const device = await this.prisma.kioskDevice.findFirst({
      where: { id: deviceId, unit: { organizationId: orgId } },
      select: { id: true, revokedAt: true },
    });
    if (!device) throw new NotFoundException({ type: 'not_found', title: 'Dispositivo não encontrado' });
    if (device.revokedAt) return { revoked: true };

    await this.prisma.$transaction(async (tx) => {
      await tx.kioskDevice.update({ where: { id: deviceId }, data: { revokedAt: new Date() } });
      await this.audit.record(
        {
          orgId,
          actorId,
          action: 'kiosk.revoked',
          entityType: 'kiosk_device',
          entityId: deviceId,
        },
        tx,
      );
    });
    return { revoked: true };
  }

  /** Valida dispositivo + PIN e resolve o operador da unidade (RN-A06/A07). */
  async loginWithPin(dto: KioskLoginDto): Promise<KioskLoginResult> {
    const dot = dto.deviceToken.indexOf('.');
    const deviceId = dot > 0 ? dto.deviceToken.slice(0, dot) : '';
    const secret = dot > 0 ? dto.deviceToken.slice(dot + 1) : '';
    if (!deviceId || !secret) {
      throw new UnauthorizedException({ type: 'invalid_device', title: 'Dispositivo inválido' });
    }

    const device = await this.prisma.kioskDevice.findUnique({
      where: { id: deviceId },
      include: { unit: { select: { id: true, organizationId: true } } },
    });
    if (!device) {
      throw new UnauthorizedException({ type: 'invalid_device', title: 'Dispositivo inválido' });
    }
    if (device.revokedAt || device.expiresAt < new Date()) {
      throw new UnauthorizedException({
        type: 'device_revoked',
        title: 'Dispositivo revogado ou expirado',
      });
    }
    if (!(await verify(device.tokenHash, secret))) {
      throw new UnauthorizedException({ type: 'invalid_device', title: 'Dispositivo inválido' });
    }

    // Operador ativo com PIN nesta unidade (PIN é único por unidade, RN-A06).
    const operators = await this.prisma.user.findMany({
      where: {
        organizationId: device.unit.organizationId,
        role: 'operator',
        status: 'active',
        pinHash: { not: null },
        userUnits: { some: { unitId: device.unitId } },
      },
    });
    for (const op of operators) {
      if (op.pinHash && (await verify(op.pinHash, dto.pin))) {
        return {
          operator: op,
          orgId: device.unit.organizationId,
          unitId: device.unitId,
          deviceId: device.id,
        };
      }
    }
    throw new UnauthorizedException({ type: 'invalid_pin', title: 'PIN inválido' });
  }
}
