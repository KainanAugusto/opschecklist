import { Body, Controller, Get, Param, Post, UseGuards } from '@nestjs/common';
import { CurrentUser, type AuthContext } from '../../common/auth/current-user.decorator';
import { Roles } from '../../common/auth/roles.decorator';
import { RolesGuard } from '../../common/auth/roles.guard';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { toPublicUser } from '../../common/user-view';
import { PlanLimit } from '../billing/plan-limit.decorator';
import { PlanLimitGuard } from '../billing/plan-limit.guard';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { InvitesService } from './invites.service';
import { acceptInviteSchema, inviteSchema, type AcceptInviteDto, type InviteDto } from './dto';

@Controller('invites')
export class InvitesController {
  constructor(private readonly invites: InvitesService) {}

  /** GET /v1/invites — convites pendentes. */
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin', 'manager')
  @Get()
  async list(@CurrentUser() auth: AuthContext) {
    return { data: await this.invites.list(auth.orgId) };
  }

  /** POST /v1/invites — cria convite (RN-A05). Limite de usuários do plano (RN-I02). */
  @UseGuards(JwtAuthGuard, RolesGuard, PlanLimitGuard)
  @Roles('admin', 'manager')
  @PlanLimit('users')
  @Post()
  create(
    @CurrentUser() auth: AuthContext,
    @Body(new ZodValidationPipe(inviteSchema)) dto: InviteDto,
  ) {
    return this.invites.create(auth.orgId, dto);
  }

  /** POST /v1/invites/:id/resend — reenvia (novo token/validade). */
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin', 'manager')
  @Post(':id/resend')
  resend(@CurrentUser() auth: AuthContext, @Param('id') id: string) {
    return this.invites.resend(auth.orgId, id);
  }

  /** POST /v1/invites/accept — público (o convidado ainda não tem sessão). */
  @Post('accept')
  async accept(@Body(new ZodValidationPipe(acceptInviteSchema)) dto: AcceptInviteDto) {
    const user = await this.invites.accept(dto);
    return { user: toPublicUser(user) };
  }
}
