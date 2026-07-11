import { Controller, Get, UseGuards } from '@nestjs/common';
import { CurrentUser, type AuthContext } from '../../common/auth/current-user.decorator';
import { Roles } from '../../common/auth/roles.decorator';
import { RolesGuard } from '../../common/auth/roles.guard';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { UnitsService } from './units.service';

@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('admin', 'manager')
@Controller('units')
export class UnitsController {
  constructor(private readonly units: UnitsService) {}

  /** GET /v1/units — unidades da organização (para publicação, dashboards etc.). */
  @Get()
  async list(@CurrentUser() auth: AuthContext) {
    const rows = await this.units.list(auth.orgId);
    return {
      data: rows.map((u) => ({
        id: u.id,
        name: u.name,
        timezone: u.timezone,
        active: u.active,
        sectors: u.sectors,
      })),
    };
  }
}
