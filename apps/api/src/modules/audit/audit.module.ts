import { Global, Module } from '@nestjs/common';
import { AuditService } from './audit.service';

/** Trilha de auditoria (RN-J01). Global para qualquer domínio registrar eventos. */
@Global()
@Module({
  providers: [AuditService],
  exports: [AuditService],
})
export class AuditModule {}
