import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { PrismaModule } from './common/prisma/prisma.module';
import { HealthModule } from './health/health.module';
import { AuthModule } from './modules/auth/auth.module';
import { OrgsModule } from './modules/orgs/orgs.module';
import { UnitsModule } from './modules/units/units.module';
import { UsersModule } from './modules/users/users.module';
import { AccountModule } from './modules/account/account.module';
import { KioskModule } from './modules/kiosk/kiosk.module';
import { TemplatesModule } from './modules/templates/templates.module';
import { SchedulesModule } from './modules/schedules/schedules.module';
import { ExecutionsModule } from './modules/executions/executions.module';
import { SyncModule } from './modules/sync/sync.module';
import { IssuesModule } from './modules/issues/issues.module';
import { NotificationsModule } from './modules/notifications/notifications.module';
import { BillingModule } from './modules/billing/billing.module';
import { MetricsModule } from './modules/metrics/metrics.module';
import { OnboardingModule } from './modules/onboarding/onboarding.module';
import { PublicModule } from './modules/public/public.module';
import { ReportsModule } from './modules/reports/reports.module';
import { PublicLibraryModule } from './modules/public-library/public-library.module';
import { AuditModule } from './modules/audit/audit.module';
import { JobsModule } from './modules/jobs/jobs.module';
import { FilesModule } from './modules/files/files.module';

/**
 * Composição raiz. Módulos espelham os domínios do doc 02 / doc 05 §3.
 */
@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    PrismaModule,
    HealthModule,
    AuthModule,
    OrgsModule,
    UnitsModule,
    UsersModule,
    KioskModule,
    TemplatesModule,
    SchedulesModule,
    ExecutionsModule,
    SyncModule,
    IssuesModule,
    NotificationsModule,
    BillingModule,
    MetricsModule,
    OnboardingModule,
    PublicModule,
    ReportsModule,
    AccountModule,
    PublicLibraryModule,
    AuditModule,
    JobsModule,
    FilesModule,
  ],
})
export class AppModule {}
