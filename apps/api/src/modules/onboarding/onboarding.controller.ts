import { Controller, Get, Post, UseGuards } from '@nestjs/common';
import { CurrentUser, type AuthContext } from '../../common/auth/current-user.decorator';
import { Roles } from '../../common/auth/roles.decorator';
import { RolesGuard } from '../../common/auth/roles.guard';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { OnboardingService } from './onboarding.service';

/**
 * Onboarding (S01.2). Status é lido por Admin/Gestor (para o checklist no
 * dashboard); pular é ação do Admin.
 */
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('onboarding')
export class OnboardingController {
  constructor(private readonly onboarding: OnboardingService) {}

  /** GET /v1/onboarding/status — progresso derivado + ativação (S01.2). */
  @Get('status')
  @Roles('admin', 'manager')
  status(@CurrentUser() auth: AuthContext) {
    return this.onboarding.getStatus(auth.orgId);
  }

  /** POST /v1/onboarding/dismiss — pula o wizard (Admin). */
  @Post('dismiss')
  @Roles('admin')
  dismiss(@CurrentUser() auth: AuthContext) {
    return this.onboarding.dismiss(auth.orgId, auth.userId);
  }
}
