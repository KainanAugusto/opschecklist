import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PrismaClient } from '@prisma/client';
import { v7 as uuidv7 } from 'uuid';
import { NotificationsService } from './notifications.service';
import type { PrismaService } from '../../common/prisma/prisma.service';
import type { ConfigService } from '@nestjs/config';

/**
 * Notificações (E07, RN-H) contra o Postgres real: central in-app (lida/não-lida,
 * link), preferências por evento, inscrição de push e o passo de entrega (marca
 * despachadas, pula usuários desativados — RN-H03).
 *
 * Sem SMTP/VAPID no ambiente de teste → os canais externos ficam desligados; o
 * foco é a mecânica da central, preferências e da fila de entrega.
 */

const prisma = new PrismaClient();
const config = { get: () => undefined } as unknown as ConfigService;
const service = new NotificationsService(prisma as unknown as PrismaService, config);

const orgId = uuidv7();
const userId = uuidv7();
const inactiveId = uuidv7();

beforeAll(async () => {
  await prisma.organization.create({
    data: { id: orgId, name: 'Teste Notif', slug: `notif-${orgId.slice(0, 8)}` },
  });
  await prisma.user.createMany({
    data: [
      { id: userId, organizationId: orgId, name: 'Ativo', role: 'manager', status: 'active' },
      { id: inactiveId, organizationId: orgId, name: 'Inativo', role: 'operator', status: 'inactive' },
    ],
  });
});

afterAll(async () => {
  await prisma.pushSubscription.deleteMany({ where: { user: { organizationId: orgId } } });
  await prisma.notification.deleteMany({ where: { user: { organizationId: orgId } } });
  await prisma.notificationPref.deleteMany({ where: { user: { organizationId: orgId } } });
  await prisma.user.deleteMany({ where: { organizationId: orgId } });
  await prisma.organization.deleteMany({ where: { id: orgId } });
  await prisma.$disconnect();
});

describe('central in-app (S07.2)', () => {
  it('lista com link direto ao recurso e conta as não lidas', async () => {
    const issueId = uuidv7();
    await prisma.notification.create({
      data: { userId, type: 'issue.created', payload: { issueId, title: 'NC X' } },
    });
    await prisma.notification.create({ data: { userId, type: 'issue.assigned', payload: { issueId } } });

    const list = await service.list(userId, false);
    expect(list).toHaveLength(2);
    expect(list[0]!.link).toBe(`/nao-conformidades/${issueId}`);
    expect(await service.unreadCount(userId)).toBe(2);
  });

  it('marcar como lida some da contagem de não lidas', async () => {
    const list = await service.list(userId, false);
    await service.markRead(userId, list[0]!.id);
    expect(await service.unreadCount(userId)).toBe(1);

    await service.markAllRead(userId);
    expect(await service.unreadCount(userId)).toBe(0);
    expect(await service.list(userId, true)).toHaveLength(0);
  });
});

describe('preferências (RN-H01)', () => {
  it('padrão é push+email ligados para os tipos conhecidos', async () => {
    const prefs = await service.getPreferences(userId);
    expect(prefs.length).toBeGreaterThan(0);
    expect(prefs.every((p) => p.push && p.email)).toBe(true);
  });

  it('desligar um canal persiste', async () => {
    await service.setPreference(userId, 'issue.created', false, true);
    const prefs = await service.getPreferences(userId);
    const p = prefs.find((x) => x.eventType === 'issue.created');
    expect(p).toMatchObject({ push: false, email: true });
  });
});

describe('web push — inscrição (RN-H01, opt-in)', () => {
  it('inscreve e reinscrever o mesmo endpoint faz upsert (sem duplicar)', async () => {
    const sub = {
      endpoint: 'https://push.example.com/abc',
      keys: { p256dh: 'p256', auth: 'auth' },
    };
    await service.subscribe(userId, sub);
    await service.subscribe(userId, { ...sub, keys: { p256dh: 'p256-2', auth: 'auth-2' } });
    const count = await prisma.pushSubscription.count({ where: { userId } });
    expect(count).toBe(1);

    await service.unsubscribe(userId, sub.endpoint);
    expect(await prisma.pushSubscription.count({ where: { userId } })).toBe(0);
  });
});

describe('entrega (job) — RN-H03', () => {
  it('marca despachadas e ignora usuários desativados', async () => {
    await prisma.notification.create({ data: { userId, type: 'issue.overdue', payload: {} } });
    await prisma.notification.create({ data: { userId: inactiveId, type: 'issue.overdue', payload: {} } });

    const r = await service.deliverPending();
    expect(r.processed).toBeGreaterThanOrEqual(1);

    // Do usuário ativo: entregue. Do inativo: continua pendente (não notifica — RN-H03).
    const activePending = await prisma.notification.count({
      where: { userId, deliveredAt: null },
    });
    const inactivePending = await prisma.notification.count({
      where: { userId: inactiveId, deliveredAt: null },
    });
    expect(activePending).toBe(0);
    expect(inactivePending).toBe(1);
  });
});
