import { InjectQueue } from '@nestjs/bullmq';
import { Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import { Queue } from 'bullmq';

/**
 * Registra os jobs repetíveis de forma idempotente (upsert) — sobrevive a
 * restart sem duplicar. Se o Redis estiver indisponível, apenas loga e segue
 * (a app ainda serve a API; os jobs voltam quando o Redis voltar).
 */
@Injectable()
export class SchedulerBootstrap implements OnModuleInit {
  private readonly logger = new Logger(SchedulerBootstrap.name);

  constructor(@InjectQueue('scheduler') private readonly queue: Queue) {}

  async onModuleInit(): Promise<void> {
    try {
      await this.queue.upsertJobScheduler(
        'materialize',
        { pattern: '0 * * * *' }, // de hora em hora (RN-D04)
        { name: 'materialize', data: {} },
      );
      await this.queue.upsertJobScheduler(
        'transitions',
        { pattern: '* * * * *' }, // a cada minuto (RN-D05)
        { name: 'transitions', data: {} },
      );
      await this.queue.upsertJobScheduler(
        'issue-escalation',
        { pattern: '0 * * * *' }, // de hora em hora — NCs vencidas (RN-G07)
        { name: 'issue-escalation', data: {} },
      );
      await this.queue.upsertJobScheduler(
        'notification-delivery',
        { pattern: '* * * * *' }, // a cada minuto — despacha push/e-mail (RN-H01)
        { name: 'notification-delivery', data: {} },
      );
      await this.queue.upsertJobScheduler(
        'digest-daily',
        { pattern: '*/15 * * * *' }, // a cada 15 min — dispara às 07:00 do fuso da unidade (S06.4)
        { name: 'digest-daily', data: {} },
      );
      await this.queue.upsertJobScheduler(
        'report-sweeper',
        { pattern: '* * * * *' }, // a cada minuto — gera PDFs de histórico assíncronos (S06.3)
        { name: 'report-sweeper', data: {} },
      );
      await this.queue.upsertJobScheduler(
        'billing-lifecycle',
        { pattern: '17 3 * * *' }, // diário 03:17 — trial→free, dunning→leitura→arquivada (S08.2)
        { name: 'billing-lifecycle', data: {} },
      );
      await this.queue.upsertJobScheduler(
        'account-export-sweeper',
        { pattern: '* * * * *' }, // a cada minuto — gera os ZIPs de export de conta (S10.1)
        { name: 'account-export-sweeper', data: {} },
      );
      this.logger.log(
        'Jobs agendados: materialize (1h), transitions (1min), issue-escalation (1h), notification-delivery (1min), digest-daily (15min), report-sweeper (1min), billing-lifecycle (diário), account-export-sweeper (1min)',
      );
    } catch (err) {
      this.logger.warn(`Não foi possível agendar os jobs (Redis?): ${(err as Error).message}`);
    }
  }
}
