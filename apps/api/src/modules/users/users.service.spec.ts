import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PrismaClient, type Organization, type Unit, type User } from '@prisma/client';
import { v7 as uuidv7 } from 'uuid';
import { InvitesService } from './invites.service';
import { UsersService } from './users.service';
import { AuditService } from '../audit/audit.service';
import type { PrismaService } from '../../common/prisma/prisma.service';

const prisma = new PrismaClient();
const audit = new AuditService(prisma as unknown as PrismaService);
const invites = new InvitesService(prisma as unknown as PrismaService);
const users = new UsersService(prisma as unknown as PrismaService, audit);

let org: Organization;
let admin: User;
let unit: Unit;

async function httpErrorType(promise: Promise<unknown>): Promise<string> {
  try {
    await promise;
    throw new Error('esperava um erro, não veio');
  } catch (err) {
    const e = err as { getResponse?: () => { type?: string }; response?: { type?: string } };
    return e.getResponse?.().type ?? e.response?.type ?? 'sem_type';
  }
}

beforeAll(async () => {
  org = await prisma.organization.create({
    data: { name: 'Equipe Teste', slug: `equipe-${uuidv7().slice(0, 8)}` },
  });
  admin = await prisma.user.create({
    data: {
      organizationId: org.id,
      name: 'Admin',
      email: `admin+${Date.now()}@teste.com`,
      passwordHash: 'x',
      role: 'admin',
      status: 'active',
    },
  });
  unit = await prisma.unit.create({
    data: { organizationId: org.id, name: 'Loja 1', timezone: 'America/Sao_Paulo' },
  });
});

afterAll(async () => {
  await prisma.userUnit.deleteMany({ where: { unit: { organizationId: org.id } } });
  await prisma.invite.deleteMany({ where: { organizationId: org.id } });
  await prisma.auditLog.deleteMany({ where: { organizationId: org.id } });
  await prisma.unit.deleteMany({ where: { organizationId: org.id } });
  await prisma.user.deleteMany({ where: { organizationId: org.id } });
  await prisma.organization.deleteMany({ where: { id: org.id } });
  await prisma.$disconnect();
});

describe('Convites (RN-A05)', () => {
  it('cria convite e o aceite gera usuário ativo vinculado à unidade', async () => {
    const email = `gestor+${Date.now()}@teste.com`;
    const { token } = await invites.create(org.id, {
      email,
      role: 'manager',
      unitIds: [unit.id],
    });

    const user = await invites.accept({ token, name: 'Márcia', password: 'senha-forte-1' });
    expect(user.role).toBe('manager');
    expect(user.status).toBe('active');
    expect(user.email).toBe(email);

    const link = await prisma.userUnit.findUnique({
      where: { userId_unitId: { userId: user.id, unitId: unit.id } },
    });
    expect(link).not.toBeNull();
  });

  it('rejeita aceite de token já usado', async () => {
    const { token } = await invites.create(org.id, {
      email: `x+${Date.now()}@teste.com`,
      role: 'operator',
      unitIds: [],
    });
    await invites.accept({ token, name: 'Um', password: 'senha-forte-1' });
    expect(
      await httpErrorType(invites.accept({ token, name: 'Dois', password: 'senha-forte-1' })),
    ).toBe('invalid_invite');
  });

  it('rejeita convite expirado (RN-A05, 7 dias)', async () => {
    const { id, token } = await invites.create(org.id, {
      email: `exp+${Date.now()}@teste.com`,
      role: 'operator',
      unitIds: [],
    });
    await prisma.invite.update({ where: { id }, data: { expiresAt: new Date(Date.now() - 1000) } });
    expect(
      await httpErrorType(invites.accept({ token, name: 'Tarde', password: 'senha-forte-1' })),
    ).toBe('invite_expired');
  });
});

describe('Operador por PIN (RN-A06)', () => {
  it('cria operador e recusa PIN duplicado na mesma unidade', async () => {
    const op = await users.createPinOperator(org.id, {
      name: 'Jean',
      unitId: unit.id,
      pin: '4821',
    });
    expect(op.role).toBe('operator');
    expect(op.email).toBeNull();
    expect(op.pinHash).toBeTruthy();

    expect(
      await httpErrorType(
        users.createPinOperator(org.id, { name: 'Outro', unitId: unit.id, pin: '4821' }),
      ),
    ).toBe('pin_taken');

    // PIN diferente na mesma unidade é aceito.
    const op2 = await users.createPinOperator(org.id, {
      name: 'Ana',
      unitId: unit.id,
      pin: '4822',
    });
    expect(op2.id).not.toBe(op.id);
  });
});

describe('Proteção do último Admin (RN-A03)', () => {
  it('impede desativar o único Admin ativo', async () => {
    expect(await httpErrorType(users.update(org.id, admin.id, { status: 'inactive' }))).toBe(
      'last_admin',
    );
  });
});

describe('Pseudonimização de ex-funcionário (RN-J04)', () => {
  it('anonimiza nome/e-mail/credenciais, mantém histórico e audita; protege o último Admin', async () => {
    const op = await prisma.user.create({
      data: {
        organizationId: org.id,
        name: 'João Operador',
        email: `joao+${Date.now()}@teste.com`,
        passwordHash: 'x',
        role: 'operator',
        status: 'active',
      },
    });

    const result = await users.pseudonymize(org.id, admin.id, op.id);
    expect(result.name).toMatch(/^Operador removido #\d+$/);
    expect(result.email).toBeNull();
    expect(result.passwordHash).toBeNull();
    expect(result.status).toBe('inactive');
    expect(result.pseudonymizedAt).not.toBeNull();

    const audit = await prisma.auditLog.findFirst({
      where: { organizationId: org.id, action: 'user.pseudonymized', entityId: op.id },
    });
    expect(audit).not.toBeNull();

    // Reprocessar o mesmo usuário → conflito (já pseudonimizado).
    expect(await httpErrorType(users.pseudonymize(org.id, admin.id, op.id))).toBe(
      'already_pseudonymized',
    );

    // O único Admin ativo não pode ser pseudonimizado (RN-A03).
    expect(await httpErrorType(users.pseudonymize(org.id, admin.id, admin.id))).toBe('last_admin');
  });
});
