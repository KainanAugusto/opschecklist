import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { FilesController } from './files.controller';
import { StorageService } from './storage.service';

/**
 * Domínio files (RN-J03) — upload e serviço de evidências (assinatura/foto).
 * StorageService é exportado para outros domínios montarem URLs (ex.: executions
 * devolve a URL da assinatura no detalhe do registro).
 */
@Module({
  imports: [AuthModule],
  controllers: [FilesController],
  providers: [StorageService],
  exports: [StorageService],
})
export class FilesModule {}
