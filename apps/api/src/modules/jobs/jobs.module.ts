import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AccountModule } from '../account/account.module';
import { BillingModule } from '../billing/billing.module';
import { ExecutionsModule } from '../executions/executions.module';
import { IssuesModule } from '../issues/issues.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { ReportsModule } from '../reports/reports.module';
import { SchedulesModule } from '../schedules/schedules.module';
import { SchedulerBootstrap } from './scheduler.bootstrap';
import { SchedulerProcessor } from './scheduler.processor';

/**
 * Jobs de sistema via BullMQ + Redis (doc 05 §3). Materialização (RN-D04) e
 * transições de estado (RN-D05).
 */
@Module({
  imports: [
    BullModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => {
        const url = new URL(config.getOrThrow<string>('REDIS_URL'));
        return {
          connection: { host: url.hostname, port: Number(url.port) || 6379 },
        };
      },
    }),
    BullModule.registerQueue({ name: 'scheduler' }),
    SchedulesModule,
    ExecutionsModule,
    IssuesModule,
    NotificationsModule,
    ReportsModule,
    BillingModule,
    AccountModule,
  ],
  providers: [SchedulerProcessor, SchedulerBootstrap],
})
export class JobsModule {}
