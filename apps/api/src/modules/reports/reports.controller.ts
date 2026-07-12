import {
  Body,
  Controller,
  Get,
  NotFoundException,
  Param,
  Post,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { Response } from 'express';
import { CurrentUser, type AuthContext } from '../../common/auth/current-user.decorator';
import { Roles } from '../../common/auth/roles.decorator';
import { RolesGuard } from '../../common/auth/roles.guard';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { historyReportSchema, type HistoryReportDto } from './dto';
import { ReportsService } from './reports.service';

/**
 * Relatórios PDF (E06/S06.3). Admin/Gestor exportam; o escopo de unidades do
 * histórico segue o papel (RN-A04). Download é escopado por organização.
 */
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('admin', 'manager')
@Controller('reports')
export class ReportsController {
  constructor(private readonly reports: ReportsService) {}

  /** POST /v1/reports/execution/:id/pdf — exporta uma execução (síncrono). */
  @Post('execution/:id/pdf')
  async execution(@CurrentUser() auth: AuthContext, @Param('id') id: string) {
    const report = await this.reports.exportExecution(auth.orgId, auth.userId, id);
    if (!report) {
      throw new NotFoundException({
        type: 'execution_not_found',
        title: 'Execução não encontrada',
      });
    }
    return report;
  }

  /** POST /v1/reports/history/pdf — exporta o histórico do período (síncrono ou job). */
  @Post('history/pdf')
  history(
    @CurrentUser() auth: AuthContext,
    @Body(new ZodValidationPipe(historyReportSchema)) dto: HistoryReportDto,
  ) {
    return this.reports.exportHistory(
      auth.orgId,
      auth.userId,
      { userId: auth.userId, role: auth.role },
      { from: dto.from, to: dto.to, unitIds: dto.units, sectorId: dto.sector },
    );
  }

  /** GET /v1/reports — lista de exports (acompanha status do assíncrono). */
  @Get()
  async list(@CurrentUser() auth: AuthContext) {
    return { data: await this.reports.list(auth.orgId) };
  }

  /** GET /v1/reports/:id — status de um export (polling do assíncrono). */
  @Get(':id')
  async status(@CurrentUser() auth: AuthContext, @Param('id') id: string) {
    const report = await this.reports.getReport(auth.orgId, id);
    if (!report)
      throw new NotFoundException({ type: 'report_not_found', title: 'Relatório não encontrado' });
    return report;
  }

  /** GET /v1/reports/:id/download — bytes do PDF (RN-J01: já auditado na geração). */
  @Get(':id/download')
  async download(@CurrentUser() auth: AuthContext, @Param('id') id: string, @Res() res: Response) {
    const file = await this.reports.download(auth.orgId, id);
    if (!file) {
      throw new NotFoundException({ type: 'report_not_ready', title: 'Relatório indisponível' });
    }
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${file.filename}"`);
    if (file.contentHash) res.setHeader('X-Content-Sha256', file.contentHash);
    res.send(file.buffer);
  }
}
