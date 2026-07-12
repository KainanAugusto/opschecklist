import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PrismaClient } from '@prisma/client';
import { hash } from '@node-rs/argon2';
import { v7 as uuidv7 } from 'uuid';
import { KioskService } from './kiosk.service';
import { AuditService } from '../audit/audit.service';
import type { PrismaService } from '../../common/prisma/prisma.service';

/**
 * Modo quiosque (RN-A07, S01.4) contra o Postgres real de dev: pareamento do
 * dispositivo, login por PIN, expiração da sessão do operador e revogação remota.
 */

const prisma = new PrismaClient();
const audit = new AuditService(prisma as unknown as PrismaService);
const service = new KioskService(prisma as unknown as PrismaService, audit);

const orgId = uuidv7();
const unitId = uuidv7();
const otherUnitId = uuidv7();
const adminId = uuidv7();
const operatorId = uuidv7();
const otherOperatorId = uuidv7();
const PIN = '4821';
const OTHER_PIN = '9090';

beforeAll(async () => {
  await prisma.organization.create({
    data: { id: orgId, name: 'Teste Kiosk', slug: `kiosk-${orgId.slice(0, 8)}` },
  });
  await prisma.unit.createMany({
    data: [
      { id: unitId, organizationId: orgId, name: 'Loja 1', timezone: 'America/Sao_Paulo' },
      { id: otherUnitId, organizationId: orgId, name: 'Loja 2', timezone: 'America/Sao_Paulo' },
    ],
  });
  await prisma.user.create({
    data: { id: adminId, organizationId: orgId, name: 'Admin', role: 'admin', status: 'active' },
  });
  await prisma.user.create({
    data: {
      id: operatorId,
      organizationId: orgId,
      name: 'Operador PIN',
      role: 'operator',
      status: 'active',
      pinHash: await hash(PIN),
    },
  });
  await prisma.userUnit.create({ data: { userId: operatorId, unitId } });
  // Operador de OUTRA unidade com PIN diferente — não deve logar no dispositivo da Loja 1.
  await prisma.user.create({
    data: {
      id: otherOperatorId,
      organizationId: orgId,
      name: 'Operador Loja 2',
      role: 'operator',
      status: 'active',
      pinHash: await hash(OTHER_PIN),
    },
  });
  await prisma.userUnit.create({ data: { userId: otherOperatorId, unitId: otherUnitId } });
});

afterAll(async () => {
  await prisma.auditLog.deleteMany({ where: { organizationId: orgId } });
  await prisma.kioskDevice.deleteMany({ where: { unit: { organizationId: orgId } } });
  await prisma.userUnit.deleteMany({ where: { userId: { in: [operatorId, otherOperatorId] } } });
  await prisma.user.deleteMany({ where: { organizationId: orgId } });
  await prisma.unit.deleteMany({ where: { organizationId: orgId } });
  await prisma.organization.deleteMany({ where: { id: orgId } });
  await prisma.$disconnect();
});

describe('provision + login por PIN (RN-A06/A07)', () => {
  it('pareia dispositivo e o operador da unidade entra com o PIN certo', async () => {
    const { device, token } = await service.provision(orgId, adminId, { unitId, name: 'Tablet caixa' });
    expect(token.startsWith(`${device.id}.`)).toBe(true);

    const r = await service.loginWithPin({ deviceToken: token, pin: PIN });
    expect(r.operator.id).toBe(operatorId);
    expect(r.unitId).toBe(unitId);
    expect(r.deviceId).toBe(device.id);
  });

  it('PIN errado é rejeitado', async () => {
    const { token } = await service.provision(orgId, adminId, { unitId, name: 'Tablet 2' });
    await expect(service.loginWithPin({ deviceToken: token, pin: '0000' })).rejects.toMatchObject({
      response: { type: 'invalid_pin' },
    });
  });

  it('PIN de operador de OUTRA unidade não entra neste dispositivo (RN-A06)', async () => {
    const { token } = await service.provision(orgId, adminId, { unitId, name: 'Tablet 3' });
    await expect(
      service.loginWithPin({ deviceToken: token, pin: OTHER_PIN }),
    ).rejects.toMatchObject({ response: { type: 'invalid_pin' } });
  });

  it('token adulterado (secret errado) é rejeitado', async () => {
    const { device } = await service.provision(orgId, adminId, { unitId, name: 'Tablet 4' });
    await expect(
      service.loginWithPin({ deviceToken: `${device.id}.secret-falso`, pin: PIN }),
    ).rejects.toMatchObject({ response: { type: 'invalid_device' } });
  });
});

describe('revogação remota e expiração (RN-A07)', () => {
  it('dispositivo revogado deixa de aceitar login', async () => {
    const { device, token } = await service.provision(orgId, adminId, { unitId, name: 'Tablet 5' });
    await service.revoke(orgId, adminId, device.id);

    await expect(service.loginWithPin({ deviceToken: token, pin: PIN })).rejects.toMatchObject({
      response: { type: 'device_revoked' },
    });
    const listed = await service.list(orgId);
    expect(listed.find((d) => d.id === device.id)?.status).toBe('revoked');
  });

  it('revogação é idempotente', async () => {
    const { device } = await service.provision(orgId, adminId, { unitId, name: 'Tablet 6' });
    expect(await service.revoke(orgId, adminId, device.id)).toEqual({ revoked: true });
    expect(await service.revoke(orgId, adminId, device.id)).toEqual({ revoked: true });
  });

  it('dispositivo expirado deixa de aceitar login', async () => {
    const { device, token } = await service.provision(orgId, adminId, { unitId, name: 'Tablet 7' });
    // Força a expiração no passado (o job de expiração é natural pelo tempo).
    await prisma.kioskDevice.update({
      where: { id: device.id },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });
    await expect(service.loginWithPin({ deviceToken: token, pin: PIN })).rejects.toMatchObject({
      response: { type: 'device_revoked' },
    });
  });
});
