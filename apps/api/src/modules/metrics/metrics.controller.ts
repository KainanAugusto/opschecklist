import { Controller, Get, NotFoundException, Param, Query, UseGuards } from '@nestjs/common';
import { CurrentUser, type AuthContext } from '../../common/auth/current-user.decorator';
import { Roles } from '../../common/auth/roles.decorator';
import { RolesGuard } from '../../common/auth/roles.guard';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { MetricsService, type MetricsFilters } from './metrics.service';

/**
 * Painel/relatórios (E06). Operador não vê dashboard (RN-A02) → só Admin/Gestor.
 * O escopo de unidades vem do papel (RN-A04), nunca do parâmetro sozinho.
 */
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('admin', 'manager')
@Controller('metrics')
export class MetricsController {
  constructor(private readonly metrics: MetricsService) {}

  /** GET /v1/metrics/overview?from=&to=&units=&sector= — painel consolidado (S06.1). */
  @Get('overview')
  overview(
    @CurrentUser() auth: AuthContext,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('units') units?: string,
    @Query('sector') sector?: string,
  ) {
    return this.metrics.overview(auth.orgId, viewer(auth), filters(from, to, units, sector));
  }

  /** GET /v1/metrics/rankings?from=&to= — ranking de unidades (pior primeiro). */
  @Get('rankings')
  rankings(
    @CurrentUser() auth: AuthContext,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('units') units?: string,
    @Query('sector') sector?: string,
  ) {
    return this.metrics.rankings(auth.orgId, viewer(auth), filters(from, to, units, sector));
  }

  /** GET /v1/metrics/units/:id?from=&to=&sector= — drill-down até a execução. */
  @Get('units/:id')
  async unitDetail(
    @CurrentUser() auth: AuthContext,
    @Param('id') id: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('sector') sector?: string,
  ) {
    const detail = await this.metrics.unitDetail(
      auth.orgId,
      viewer(auth),
      id,
      filters(from, to, undefined, sector),
    );
    if (!detail) {
      throw new NotFoundException({ type: 'unit_not_found', title: 'Unidade fora do seu acesso' });
    }
    return detail;
  }
}

const viewer = (auth: AuthContext) => ({ userId: auth.userId, role: auth.role });

function filters(from?: string, to?: string, units?: string, sector?: string): MetricsFilters {
  return {
    from,
    to,
    unitIds: units
      ? units
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean)
      : undefined,
    sectorId: sector,
  };
}
