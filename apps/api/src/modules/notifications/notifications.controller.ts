import { Body, Controller, Get, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { CurrentUser, type AuthContext } from '../../common/auth/current-user.decorator';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { NotificationsService } from './notifications.service';
import {
  pushSubscribeSchema,
  pushUnsubscribeSchema,
  setPrefSchema,
  type PushSubscribeDto,
  type PushUnsubscribeDto,
  type SetPrefDto,
} from './dto';

@UseGuards(JwtAuthGuard)
@Controller('notifications')
export class NotificationsController {
  constructor(private readonly notifications: NotificationsService) {}

  /** GET /v1/notifications?unread=true — central in-app (S07.2). */
  @Get()
  async list(@CurrentUser() auth: AuthContext, @Query('unread') unread?: string) {
    return { data: await this.notifications.list(auth.userId, unread === 'true') };
  }

  /** GET /v1/notifications/unread-count — badge do sino. */
  @Get('unread-count')
  async unreadCount(@CurrentUser() auth: AuthContext) {
    return { count: await this.notifications.unreadCount(auth.userId) };
  }

  /** GET /v1/notifications/preferences — preferências por evento (RN-H01). */
  @Get('preferences')
  async preferences(@CurrentUser() auth: AuthContext) {
    return { data: await this.notifications.getPreferences(auth.userId) };
  }

  /** PUT /v1/notifications/preferences — atualiza um canal por evento. */
  @Patch('preferences')
  setPreference(
    @CurrentUser() auth: AuthContext,
    @Body(new ZodValidationPipe(setPrefSchema)) dto: SetPrefDto,
  ) {
    return this.notifications.setPreference(auth.userId, dto.eventType, dto.push, dto.email);
  }

  /** GET /v1/notifications/vapid-public-key — chave pública p/ inscrever o push. */
  @Get('vapid-public-key')
  vapidKey() {
    return this.notifications.getVapidPublicKey();
  }

  /** POST /v1/notifications/push/subscribe — opt-in de web push (RN-H01). */
  @Post('push/subscribe')
  subscribe(
    @CurrentUser() auth: AuthContext,
    @Body(new ZodValidationPipe(pushSubscribeSchema)) dto: PushSubscribeDto,
  ) {
    return this.notifications.subscribe(auth.userId, dto);
  }

  /** POST /v1/notifications/push/unsubscribe — remove a inscrição do dispositivo. */
  @Post('push/unsubscribe')
  unsubscribe(
    @CurrentUser() auth: AuthContext,
    @Body(new ZodValidationPipe(pushUnsubscribeSchema)) dto: PushUnsubscribeDto,
  ) {
    return this.notifications.unsubscribe(auth.userId, dto.endpoint);
  }

  /** PATCH /v1/notifications/:id/read — marca como lida (S07.2). */
  @Patch(':id/read')
  markRead(@CurrentUser() auth: AuthContext, @Param('id') id: string) {
    return this.notifications.markRead(auth.userId, id);
  }

  /** POST /v1/notifications/read-all — marca todas como lidas. */
  @Post('read-all')
  markAllRead(@CurrentUser() auth: AuthContext) {
    return this.notifications.markAllRead(auth.userId);
  }
}
