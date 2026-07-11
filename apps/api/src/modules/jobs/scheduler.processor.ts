import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import { type Job } from 'bullmq';
import { ExecutionsService } from '../executions/executions.service';
import { SchedulesService } from '../schedules/schedules.service';

/**
 * Worker dos jobs de sistema (doc 05 §3):
 *  - `materialize`  → RN-D04 (execuções 48h à frente, idempotente)
 *  - `transitions`  → RN-D05 (abrir/atrasar/perder por tempo)
 */
@Processor('scheduler')
export class SchedulerProcessor extends WorkerHost {
  private readonly logger = new Logger(SchedulerProcessor.name);

  constructor(
    private readonly schedules: SchedulesService,
    private readonly executions: ExecutionsService,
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
      default:
        return null;
    }
  }
}
