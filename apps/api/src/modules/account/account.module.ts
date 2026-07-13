import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { FilesModule } from '../files/files.module';
import { AccountExportService } from './account-export.service';
import { AccountController } from './account.controller';
import { AccountService } from './account.service';

/**
 * Domínio account (E10, RN-J) — export completo (S10.1) e exclusão de conta.
 * Exporta o AccountExportService para o job `account-export-sweeper` gerar os
 * ZIPs. StorageService vem do FilesModule; AuditService é global.
 */
@Module({
  imports: [AuthModule, FilesModule],
  controllers: [AccountController],
  providers: [AccountService, AccountExportService],
  exports: [AccountExportService],
})
export class AccountModule {}
