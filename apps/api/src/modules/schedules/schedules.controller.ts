import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { CurrentUser, type AuthContext } from '../../common/auth/current-user.decorator';
import { Roles } from '../../common/auth/roles.decorator';
import { RolesGuard } from '../../common/auth/roles.guard';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { SchedulesService } from './schedules.service';
import {
  createScheduleSchema,
  updateScheduleSchema,
  type CreateScheduleDto,
  type UpdateScheduleDto,
} from './dto';

@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('admin', 'manager')
@Controller('schedules')
export class SchedulesController {
  constructor(private readonly schedules: SchedulesService) {}

  @Get()
  async list(@CurrentUser() auth: AuthContext) {
    const rows = await this.schedules.list(auth.orgId);
    return {
      data: rows.map((s) => ({
        id: s.id,
        active: s.active,
        template: s.template.currentVersion?.name ?? null,
        unit: s.unit.name,
        window: `${s.windowStartTime}–${s.windowEndTime}`,
        toleranceMinutes: s.toleranceMinutes,
      })),
    };
  }

  @Post()
  create(
    @CurrentUser() auth: AuthContext,
    @Body(new ZodValidationPipe(createScheduleSchema)) dto: CreateScheduleDto,
  ) {
    return this.schedules.create(auth.orgId, auth.userId, dto);
  }

  @Get(':id')
  get(@CurrentUser() auth: AuthContext, @Param('id') id: string) {
    return this.schedules.get(auth.orgId, id);
  }

  /** GET /v1/schedules/:id/preview?days=7 — próximas ocorrências (S03.1). */
  @Get(':id/preview')
  async preview(
    @CurrentUser() auth: AuthContext,
    @Param('id') id: string,
    @Query('days') days?: string,
  ) {
    const d = Math.min(Math.max(Number(days) || 7, 1), 60);
    const occ = await this.schedules.preview(auth.orgId, id, d);
    return {
      data: occ.map((o) => ({
        scheduledDate: o.scheduledDate,
        occurrenceLabel: o.occurrenceLabel,
        windowOpensAt: o.windowOpensAt.toISOString(),
        windowClosesAt: o.windowClosesAt.toISOString(),
        expiresAt: o.expiresAt.toISOString(),
      })),
    };
  }

  @Patch(':id')
  update(
    @CurrentUser() auth: AuthContext,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(updateScheduleSchema)) dto: UpdateScheduleDto,
  ) {
    return this.schedules.update(auth.orgId, id, dto);
  }

  @Delete(':id')
  deactivate(@CurrentUser() auth: AuthContext, @Param('id') id: string) {
    return this.schedules.deactivate(auth.orgId, id);
  }
}
