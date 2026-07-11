import { Module } from '@nestjs/common';
import { RolesGuard } from '../../common/auth/roles.guard';
import { AuthModule } from '../auth/auth.module';
import { UnitsController } from './units.controller';
import { UnitsService } from './units.service';

/** Domínio units (RN-B0x). Por ora: listagem (para publicação de templates). */
@Module({
  imports: [AuthModule],
  controllers: [UnitsController],
  providers: [UnitsService, RolesGuard],
})
export class UnitsModule {}
