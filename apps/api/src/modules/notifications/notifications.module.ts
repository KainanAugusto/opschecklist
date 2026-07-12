import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { NotificationsController } from './notifications.controller';
import { NotificationsService } from './notifications.service';

/**
 * Domínio notifications (E07, RN-H) — central in-app (S07.2) + entrega por web
 * push (VAPID) e e-mail (S07.1). Exporta o serviço para o job de entrega e para
 * outros domínios criarem notificações. AuthModule dá o JwtAuthGuard.
 */
@Module({
  imports: [AuthModule],
  controllers: [NotificationsController],
  providers: [NotificationsService],
  exports: [NotificationsService],
})
export class NotificationsModule {}
