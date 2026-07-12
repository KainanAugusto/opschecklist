import { Module } from '@nestjs/common';
import { RolesGuard } from '../../common/auth/roles.guard';
import { AuthModule } from '../auth/auth.module';
import { BillingModule } from '../billing/billing.module';
import { InvitesController } from './invites.controller';
import { InvitesService } from './invites.service';
import { UsersController } from './users.controller';
import { UsersService } from './users.service';

/**
 * Domínio users — equipe, convites (RN-A05) e operador por PIN (RN-A06).
 * Importa AuthModule (JwtAuthGuard/TokensService) e BillingModule (PlanLimitGuard,
 * RN-I02).
 */
@Module({
  imports: [AuthModule, BillingModule],
  controllers: [UsersController, InvitesController],
  providers: [UsersService, InvitesService, RolesGuard],
})
export class UsersModule {}
