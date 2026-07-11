import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { ExecutionsController } from './executions.controller';
import { ExecutionsService } from './executions.service';

/**
 * Domínio executions — fila do operador (S04.1) e transições de estado por tempo
 * (RN-D05, acionadas pelo job de transições). A execução em si (responder,
 * concluir) roda pelo protocolo de sync (doc 05 §6, módulo sync).
 */
@Module({
  imports: [AuthModule],
  controllers: [ExecutionsController],
  providers: [ExecutionsService],
  exports: [ExecutionsService],
})
export class ExecutionsModule {}
