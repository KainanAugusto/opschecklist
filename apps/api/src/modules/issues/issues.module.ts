import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { IssuesController } from './issues.controller';
import { IssuesService } from './issues.service';

/**
 * Domínio issues (E05, RN-G) — não-conformidades e ações corretivas. Exporta o
 * serviço para o módulo sync abrir NC automática na conclusão (RN-G01) e para o
 * job de escalonamento de vencidas (RN-G07). AuditService vem do módulo global.
 */
@Module({
  imports: [AuthModule],
  controllers: [IssuesController],
  providers: [IssuesService],
  exports: [IssuesService],
})
export class IssuesModule {}
