import { Module } from '@nestjs/common';
import { SyncController } from './sync.controller';
import { SyncService } from './sync.service';

/**
 * Domínio sync — o protocolo de sincronização offline (doc 05 §6, doc 06 §3).
 * A peça crítica do produto: replay idempotente por client_uuid + resolução de
 * conflito de claim. PrismaService vem do PrismaModule global.
 */
@Module({
  controllers: [SyncController],
  providers: [SyncService],
})
export class SyncModule {}
