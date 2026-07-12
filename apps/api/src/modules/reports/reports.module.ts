import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { FilesModule } from '../files/files.module';
import { ReportsController } from './reports.controller';
import { ReportsService } from './reports.service';

/**
 * Domínio reports (E06/S06.3) — export de execução/histórico em PDF com hash
 * SHA-256 (NFR-07). Exporta o serviço para o job `report-sweeper` (JobsModule)
 * gerar os assíncronos (>50). StorageService vem do FilesModule; AuditService é
 * global; AuthModule dá o JwtAuthGuard.
 */
@Module({
  imports: [AuthModule, FilesModule],
  controllers: [ReportsController],
  providers: [ReportsService],
  exports: [ReportsService],
})
export class ReportsModule {}
