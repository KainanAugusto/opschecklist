import { Module } from '@nestjs/common';
import { RolesGuard } from '../../common/auth/roles.guard';
import { AuthModule } from '../auth/auth.module';
import { SchedulesController } from './schedules.controller';
import { SchedulesService } from './schedules.service';

/**
 * Domínio schedules (RN-D0x): agendamento com recorrência e janela por turno.
 * Materialização de execuções (RN-D04) e transições (RN-D05) chegam com os jobs.
 */
@Module({
  imports: [AuthModule],
  controllers: [SchedulesController],
  providers: [SchedulesService, RolesGuard],
  exports: [SchedulesService],
})
export class SchedulesModule {}
