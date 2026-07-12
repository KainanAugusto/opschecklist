import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { OnboardingController } from './onboarding.controller';
import { OnboardingService } from './onboarding.service';

/**
 * Domínio onboarding (S01.2) — status derivado do wizard + métrica de ativação
 * (doc 01 §8). AuthModule dá o JwtAuthGuard; AuditService é global.
 */
@Module({
  imports: [AuthModule],
  controllers: [OnboardingController],
  providers: [OnboardingService],
})
export class OnboardingModule {}
