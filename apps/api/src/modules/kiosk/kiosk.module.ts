import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { KioskController } from './kiosk.controller';
import { KioskService } from './kiosk.service';

/**
 * Domínio kiosk (RN-A07, S01.4) — dispositivo pareado por Gestor/Admin + login de
 * operador por PIN. AuthModule fornece TokensService (sessão curta) e JwtAuthGuard;
 * AuditService vem do módulo global de auditoria.
 */
@Module({
  imports: [AuthModule],
  controllers: [KioskController],
  providers: [KioskService],
})
export class KioskModule {}
