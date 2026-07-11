import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { ExecutionStatus } from '@opsck/shared';
import { type $Enums } from '@prisma/client';
import { CurrentUser, type AuthContext } from '../../common/auth/current-user.decorator';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { ExecutionsService } from './executions.service';

@UseGuards(JwtAuthGuard)
@Controller('executions')
export class ExecutionsController {
  constructor(private readonly executions: ExecutionsService) {}

  /** GET /v1/executions?unit=&status= — fila e histórico (S04.1, índice quente). */
  @Get()
  async list(
    @CurrentUser() auth: AuthContext,
    @Query('unit') unitId?: string,
    @Query('status') status?: string,
  ) {
    const requested = status ? status.split(',').map((s) => s.trim()) : [];
    const statuses = requested.filter((s): s is $Enums.ExecutionStatus =>
      (ExecutionStatus.options as readonly string[]).includes(s),
    );

    const rows = await this.executions.listForUnit(
      auth.orgId,
      unitId,
      statuses.length ? statuses : undefined,
    );
    return {
      data: rows.map((e) => ({
        id: e.id,
        status: e.status,
        occurrenceLabel: e.occurrenceLabel,
        template: e.templateVersion.name,
        windowOpensAt: e.windowOpensAt.toISOString(),
        windowClosesAt: e.windowClosesAt.toISOString(),
        expiresAt: e.expiresAt.toISOString(),
        assignedUser: e.assignedUser ? { id: e.assignedUser.id, name: e.assignedUser.name } : null,
      })),
    };
  }
}
