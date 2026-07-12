import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { MetricsController } from './metrics.controller';
import { MetricsService } from './metrics.service';

/**
 * Domínio metrics (E06/S06.1) — painel consolidado de conformidade, pontualidade
 * e NCs por unidade (RN-E10), com drill-down até a execução. AuthModule fornece
 * o TokensService do JwtAuthGuard; PrismaService vem do módulo global.
 */
@Module({
  imports: [AuthModule],
  controllers: [MetricsController],
  providers: [MetricsService],
})
export class MetricsModule {}
