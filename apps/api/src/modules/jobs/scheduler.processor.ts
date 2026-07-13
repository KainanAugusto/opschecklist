import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import { type Job } from 'bullmq';
import { AccountExportService } from '../account/account-export.service';
import { BillingService } from '../billing/billing.service';
import { ExecutionsService } from '../executions/executions.service';
import { IssuesService } from '../issues/issues.service';
import { DigestService } from '../notifications/digest.service';
import { NotificationsService } from '../notifications/notifications.service';
import { ReportsService } from '../reports/reports.service';
import { SchedulesService } from '../schedules/schedules.service';

/**
 * Worker dos jobs de sistema (doc 05 §3):
 *  - `materialize`  → RN-D04 (execuções 48h à frente, idempotente)
 *  - `transitions`  → RN-D05 (abrir/atrasar/perder por tempo)
 *  - `issue-escalation` → RN-G07 (NCs vencidas notificam responsável e Gestor)
 *  - `notification-delivery` → RN-H01 (despacha push/e-mail das pendentes)
 *  - `digest-daily` → RN-H02/S06.4 (resumo do Gestor às 07:00 do fuso da unidade)
 *  - `report-sweeper` → S06.3 (gera os PDFs de histórico assíncronos, >50)
 */
@Processor('scheduler')
export class SchedulerProcessor extends WorkerHost {
  private readonly logger = new Logger(SchedulerProcessor.name);

  constructor(
    private readonly schedules: SchedulesService,
    private readonly executions: ExecutionsService,
    private readonly issues: IssuesService,
    private readonly notifications: NotificationsService,
    private readonly digest: DigestService,
    private readonly reports: ReportsService,
    private readonly billing: BillingService,
    private readonly accountExport: AccountExportService,
  ) {
    super();
  }

  async process(job: Job): Promise<unknown> {
    switch (job.name) {
      case 'materialize': {
        const created = await this.schedules.materialize();
        if (created > 0) this.logger.log(`materialize: ${created} execuções criadas`);
        return { created };
      }
      case 'transitions': {
        const result = await this.executions.runTransitions();
        if (result.opened || result.overdue || result.missed) {
          this.logger.log(`transitions: ${JSON.stringify(result)}`);
        }
        return result;
      }
      case 'issue-escalation': {
        const notified = await this.issues.escalateOverdue();
        if (notified > 0) this.logger.log(`issue-escalation: ${notified} NCs vencidas notificadas`);
        return { notified };
      }
      case 'notification-delivery': {
        const r = await this.notifications.deliverPending();
        if (r.processed > 0) {
          this.logger.log(
            `notification-delivery: ${r.processed} (e-mail ${r.emails}, push ${r.pushes})`,
          );
        }
        return r;
      }
      case 'digest-daily': {
        const r = await this.digest.runDailyDigests();
        if (r.sent > 0) this.logger.log(`digest-daily: ${r.sent} unidades resumidas`);
        return r;
      }
      case 'report-sweeper': {
        const r = await this.reports.processPendingHistory();
        if (r.generated > 0) this.logger.log(`report-sweeper: ${r.generated} relatórios gerados`);
        return r;
      }
      case 'billing-lifecycle': {
        const r = await this.billing.runLifecycle();
        if (r.processed > 0) this.logger.log(`billing-lifecycle: ${r.processed} orgs avaliadas`);
        return r;
      }
      case 'account-export-sweeper': {
        const r = await this.accountExport.processPending();
        if (r.generated > 0)
          this.logger.log(`account-export-sweeper: ${r.generated} exports gerados`);
        return r;
      }
      default:
        return null;
    }
  }
}
