import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { IssuesModule } from '../issues/issues.module';
import { SyncController } from './sync.controller';
import { SyncService } from './sync.service';

/**
 * Domínio sync — o protocolo de sincronização offline (doc 05 §6, doc 06 §3).
 * A peça crítica do produto: replay idempotente por client_uuid + resolução de
 * conflito de claim. PrismaService vem do PrismaModule global; AuthModule dá o
 * JwtAuthGuard que identifica o operador.
 */
@Module({
  imports: [AuthModule, IssuesModule],
  controllers: [SyncController],
  providers: [SyncService],
})
export class SyncModule {}
