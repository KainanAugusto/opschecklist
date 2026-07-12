import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { DigestService } from './digest.service';
import { NotificationsController } from './notifications.controller';
import { NotificationsService } from './notifications.service';

/**
 * Domínio notifications (E07, RN-H) — central in-app (S07.2) + entrega por web
 * push (VAPID) e e-mail (S07.1) + resumo diário do Gestor (S06.4/DigestService,
 * RN-H02). Exporta os serviços para os jobs (entrega + digest) e para outros
 * domínios criarem notificações. AuthModule dá o JwtAuthGuard.
 */
@Module({
  imports: [AuthModule],
  controllers: [NotificationsController],
  providers: [NotificationsService, DigestService],
  exports: [NotificationsService, DigestService],
})
export class NotificationsModule {}
