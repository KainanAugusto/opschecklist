import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma } from '@prisma/client';
import nodemailer, { type Transporter } from 'nodemailer';
import webpush from 'web-push';
import { PrismaService } from '../../common/prisma/prisma.service';

type Tx = Prisma.TransactionClient;

/** Tipos de evento padrão (RN-H02) — base das preferências por usuário. */
export const EVENT_TYPES = [
  'window.open',
  'execution.expiring',
  'execution.missed',
  'issue.created',
  'issue.assigned',
  'issue.overdue',
  'digest.daily',
] as const;
export type EventType = (typeof EVENT_TYPES)[number];

interface PushSubscriptionInput {
  endpoint: string;
  keys: { p256dh: string; auth: string };
}

/**
 * Notificações (E07, RN-H). Central in-app (S07.2) + entrega por web push (VAPID)
 * e e-mail (S07.1), com preferências por usuário e tipo de evento (RN-H01). Toda
 * notificação nasce como linha `notifications` (a central é a fonte da verdade);
 * um job despacha os canais externos das ainda não entregues (`deliveredAt` nulo),
 * respeitando preferências e pulando usuários desativados (RN-H03).
 */
@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);
  private readonly mailer: Transporter | null;
  private readonly mailFrom: string;
  private readonly pushEnabled: boolean;
  private readonly vapidPublicKey: string;
  private readonly webOrigin: string;

  constructor(
    private readonly prisma: PrismaService,
    config: ConfigService,
  ) {
    this.webOrigin = config.get<string>('WEB_ORIGIN') ?? 'http://localhost:3000';

    const smtpHost = config.get<string>('SMTP_HOST');
    this.mailFrom = config.get<string>('SMTP_FROM') ?? 'OpsChecklist <no-reply@opschecklist.local>';
    this.mailer = smtpHost
      ? nodemailer.createTransport({
          host: smtpHost,
          port: Number(config.get<string>('SMTP_PORT') ?? 1025),
          secure: false,
        })
      : null;

    this.vapidPublicKey = config.get<string>('VAPID_PUBLIC_KEY') ?? '';
    const vapidPrivate = config.get<string>('VAPID_PRIVATE_KEY') ?? '';
    const subject = config.get<string>('VAPID_SUBJECT') ?? 'mailto:ops@opschecklist.local';
    this.pushEnabled = Boolean(this.vapidPublicKey && vapidPrivate);
    if (this.pushEnabled) webpush.setVapidDetails(subject, this.vapidPublicKey, vapidPrivate);
  }

  // ————————————————————————————— Central (S07.2) —————————————————————————————

  /** Cria uma notificação central (a entrega dos canais é feita pelo job). */
  async create(
    tx: Tx,
    userId: string,
    type: string,
    payload: Prisma.InputJsonValue,
  ): Promise<void> {
    await tx.notification.create({ data: { userId, type, payload } });
  }

  async list(userId: string, unreadOnly: boolean) {
    const rows = await this.prisma.notification.findMany({
      where: { userId, ...(unreadOnly ? { readAt: null } : {}) },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
    return rows.map((n) => ({
      id: n.id,
      type: n.type,
      payload: n.payload,
      link: this.linkFor(n.type, n.payload),
      readAt: n.readAt?.toISOString() ?? null,
      createdAt: n.createdAt.toISOString(),
    }));
  }

  unreadCount(userId: string): Promise<number> {
    return this.prisma.notification.count({ where: { userId, readAt: null } });
  }

  async markRead(userId: string, id: string): Promise<{ ok: boolean }> {
    await this.prisma.notification.updateMany({
      where: { id, userId, readAt: null },
      data: { readAt: new Date() },
    });
    return { ok: true };
  }

  async markAllRead(userId: string): Promise<{ ok: boolean }> {
    await this.prisma.notification.updateMany({
      where: { userId, readAt: null },
      data: { readAt: new Date() },
    });
    return { ok: true };
  }

  // ———————————————————————————— Preferências (RN-H01) ————————————————————————————

  /** Preferências por tipo de evento; tipos sem linha assumem o padrão (push+email on). */
  async getPreferences(userId: string) {
    const saved = await this.prisma.notificationPref.findMany({ where: { userId } });
    const byType = new Map(saved.map((p) => [p.eventType, p]));
    return EVENT_TYPES.map((eventType) => {
      const p = byType.get(eventType);
      return { eventType, push: p?.push ?? true, email: p?.email ?? true };
    });
  }

  async setPreference(userId: string, eventType: string, push: boolean, email: boolean) {
    await this.prisma.notificationPref.upsert({
      where: { userId_eventType: { userId, eventType } },
      update: { push, email },
      create: { userId, eventType, push, email },
    });
    return { eventType, push, email };
  }

  // —————————————————————————————— Web push (RN-H01) ——————————————————————————————

  getVapidPublicKey(): { publicKey: string; enabled: boolean } {
    return { publicKey: this.vapidPublicKey, enabled: this.pushEnabled };
  }

  async subscribe(userId: string, sub: PushSubscriptionInput) {
    await this.prisma.pushSubscription.upsert({
      where: { endpoint: sub.endpoint },
      update: { userId, p256dh: sub.keys.p256dh, auth: sub.keys.auth },
      create: { userId, endpoint: sub.endpoint, p256dh: sub.keys.p256dh, auth: sub.keys.auth },
    });
    return { ok: true };
  }

  async unsubscribe(userId: string, endpoint: string) {
    await this.prisma.pushSubscription.deleteMany({ where: { userId, endpoint } });
    return { ok: true };
  }

  // ————————————————————————————— Entrega (job) —————————————————————————————

  /**
   * Despacha os canais externos (push + e-mail) das notificações ainda não
   * entregues, respeitando preferências e pulando usuários desativados (RN-H03).
   * Best-effort: marca `deliveredAt` após tentar, para não reenviar em loop.
   */
  async deliverPending(
    limit = 200,
  ): Promise<{ processed: number; emails: number; pushes: number }> {
    const pending = await this.prisma.notification.findMany({
      where: { deliveredAt: null, user: { status: 'active' } },
      orderBy: { createdAt: 'asc' },
      take: limit,
      include: {
        user: { select: { email: true, status: true, pushSubscriptions: true } },
      },
    });

    let emails = 0;
    let pushes = 0;
    const prefCache = new Map<string, { push: boolean; email: boolean }>();

    for (const n of pending) {
      const pref = await this.prefFor(n.userId, n.type, prefCache);
      if (pref.email && n.user.email && this.mailer) {
        if (await this.sendEmail(n.user.email, n.type, n.payload)) emails++;
      }
      if (pref.push && this.pushEnabled && n.user.pushSubscriptions.length > 0) {
        pushes += await this.sendPush(n.user.pushSubscriptions, n.type, n.payload);
      }
      await this.prisma.notification.update({
        where: { id: n.id },
        data: { deliveredAt: new Date() },
      });
    }
    return { processed: pending.length, emails, pushes };
  }

  // — helpers —

  private async prefFor(
    userId: string,
    type: string,
    cache: Map<string, { push: boolean; email: boolean }>,
  ): Promise<{ push: boolean; email: boolean }> {
    const key = `${userId}:${type}`;
    const cached = cache.get(key);
    if (cached) return cached;
    const pref = await this.prisma.notificationPref.findUnique({
      where: { userId_eventType: { userId, eventType: type } },
    });
    const value = { push: pref?.push ?? true, email: pref?.email ?? true };
    cache.set(key, value);
    return value;
  }

  private async sendEmail(to: string, type: string, payload: Prisma.JsonValue): Promise<boolean> {
    const { subject, body } = this.emailContent(type, payload);
    const link = this.linkFor(type, payload);
    try {
      await this.mailer!.sendMail({
        from: this.mailFrom,
        to,
        subject,
        text: link ? `${body}\n\n${this.webOrigin}${link}` : body,
      });
      return true;
    } catch (err) {
      this.logger.warn(`Falha ao enviar e-mail (${type}): ${(err as Error).message}`);
      return false;
    }
  }

  private async sendPush(
    subs: { id: string; endpoint: string; p256dh: string; auth: string }[],
    type: string,
    payload: Prisma.JsonValue,
  ): Promise<number> {
    const { subject, body } = this.emailContent(type, payload);
    const data = JSON.stringify({ title: subject, body, link: this.linkFor(type, payload) });
    let sent = 0;
    for (const s of subs) {
      try {
        await webpush.sendNotification(
          { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
          data,
        );
        sent++;
      } catch (err) {
        const code = (err as { statusCode?: number }).statusCode;
        if (code === 404 || code === 410) {
          await this.prisma.pushSubscription.delete({ where: { id: s.id } }).catch(() => undefined);
        } else {
          this.logger.warn(`Falha no push (${type}): ${(err as Error).message}`);
        }
      }
    }
    return sent;
  }

  /** Link direto ao recurso (S07.2) a partir do tipo + payload. */
  private linkFor(type: string, payload: Prisma.JsonValue): string | null {
    const p = (payload ?? {}) as Record<string, unknown>;
    if (type.startsWith('issue.') && typeof p.issueId === 'string') {
      return `/nao-conformidades/${p.issueId}`;
    }
    if (type.startsWith('execution.') && typeof p.executionId === 'string') {
      return `/registros/${p.executionId}`;
    }
    if (type === 'report.ready' && typeof p.reportId === 'string') {
      return `/relatorios/${p.reportId}`;
    }
    if (type === 'digest.daily') return '/painel';
    return null;
  }

  private emailContent(type: string, payload: Prisma.JsonValue): { subject: string; body: string } {
    const p = (payload ?? {}) as Record<string, unknown>;
    const title = typeof p.title === 'string' ? p.title : '';
    switch (type) {
      case 'issue.created':
        return { subject: `Nova não-conformidade: ${title}`, body: `Uma NC foi aberta: ${title}.` };
      case 'issue.assigned':
        return {
          subject: `NC atribuída a você: ${title}`,
          body: `Você é responsável pela NC: ${title}.`,
        };
      case 'issue.overdue':
        return { subject: `NC vencida: ${title}`, body: `A NC "${title}" passou do prazo.` };
      case 'execution.missed':
        return { subject: 'Execução perdida', body: 'Uma execução expirou sem ser concluída.' };
      case 'execution.expiring':
        return { subject: 'Execução prestes a expirar', body: 'Uma execução vence em breve.' };
      case 'window.open':
        return { subject: 'Novo checklist disponível', body: 'Há um checklist para executar.' };
      case 'report.ready': {
        const name = typeof p.filename === 'string' ? p.filename : 'seu relatório';
        return {
          subject: 'Seu relatório em PDF está pronto',
          body: `${name} foi gerado e está disponível para download.`,
        };
      }
      case 'digest.daily': {
        const unit = typeof p.unitName === 'string' ? ` — ${p.unitName}` : '';
        return {
          subject: `Resumo diário${unit}`,
          body: this.digestBody(p),
        };
      }
      default:
        return { subject: 'OpsChecklist', body: 'Você tem uma nova notificação.' };
    }
  }

  /** Corpo do resumo diário (RN-H02): pendências de ontem + agenda de hoje. */
  private digestBody(p: Record<string, unknown>): string {
    const n = (k: string) => (typeof p[k] === 'number' ? (p[k] as number) : 0);
    const pend = n('missedYesterday') + n('overdueOpen');
    return (
      `Pendências de ontem: ${pend} (${n('missedYesterday')} perdidas, ${n('overdueOpen')} atrasadas). ` +
      `Agenda de hoje: ${n('todayTotal')} execuções previstas.`
    );
  }
}
