import { Body, Controller, Delete, Get, Param, Patch, Post, UseGuards } from '@nestjs/common';
import { CurrentUser, type AuthContext } from '../../common/auth/current-user.decorator';
import { Roles } from '../../common/auth/roles.decorator';
import { RolesGuard } from '../../common/auth/roles.guard';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { UnitsService } from './units.service';
import {
  createSectorSchema,
  updateUnitSchema,
  type CreateSectorDto,
  type UpdateUnitDto,
} from './dto';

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

  /** PATCH /v1/units/:id — renomear/trocar fuso (RN-B03, wizard S01.2). */
  @Patch(':id')
  async update(
    @CurrentUser() auth: AuthContext,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(updateUnitSchema)) dto: UpdateUnitDto,
  ) {
    const u = await this.units.update(auth.orgId, auth.userId, id, dto);
    return { id: u.id, name: u.name, timezone: u.timezone, active: u.active };
  }

  /** POST /v1/units/:id/sectors — novo setor (RN-B02, wizard S01.2). */
  @Post(':id/sectors')
  addSector(
    @CurrentUser() auth: AuthContext,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(createSectorSchema)) dto: CreateSectorDto,
  ) {
    return this.units.addSector(auth.orgId, auth.userId, id, dto);
  }

  /** DELETE /v1/units/:id/sectors/:sectorId — remove setor (RN-B02). */
  @Delete(':id/sectors/:sectorId')
  removeSector(
    @CurrentUser() auth: AuthContext,
    @Param('id') id: string,
    @Param('sectorId') sectorId: string,
  ) {
    return this.units.removeSector(auth.orgId, auth.userId, id, sectorId);
  }
}
