import { Module } from '@nestjs/common';
import { RolesGuard } from '../../common/auth/roles.guard';
import { AuthModule } from '../auth/auth.module';
import { BillingModule } from '../billing/billing.module';
import { TemplatesController } from './templates.controller';
import { TemplatesService } from './templates.service';

/**
 * Domínio templates (doc 02 §C). No S02.4: criar (mínimo), arquivar (RN-C06) e
 * duplicar. Editor completo, versionamento e publicação chegam no Sprint 2.
 */
@Module({
  imports: [AuthModule, BillingModule],
  controllers: [TemplatesController],
  providers: [TemplatesService, RolesGuard],
})
export class TemplatesModule {}
