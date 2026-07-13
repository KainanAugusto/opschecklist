import { Body, Controller, Get, Param, Patch, Post, UseGuards } from '@nestjs/common';
import { CurrentUser, type AuthContext } from '../../common/auth/current-user.decorator';
import { Roles } from '../../common/auth/roles.decorator';
import { RolesGuard } from '../../common/auth/roles.guard';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { toPublicUser } from '../../common/user-view';
import { PlanLimit } from '../billing/plan-limit.decorator';
import { PlanLimitGuard } from '../billing/plan-limit.guard';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { UsersService } from './users.service';
import {
  pinOperatorSchema,
  updateUserSchema,
  type PinOperatorDto,
  type UpdateUserDto,
} from './dto';

@UseGuards(JwtAuthGuard, RolesGuard, PlanLimitGuard)
@Controller('users')
export class UsersController {
  constructor(private readonly users: UsersService) {}

  /** GET /v1/users — equipe com papéis e vínculos (RN-A02/A04). */
  @Roles('admin', 'manager')
  @Get()
  async list(@CurrentUser() auth: AuthContext) {
    const users = await this.users.list(auth.orgId);
    return {
      data: users.map((u) => ({
        ...toPublicUser(u),
        unitIds: u.userUnits.map((x) => x.unitId),
      })),
    };
  }

  /** POST /v1/users/pin-operator — operador sem e-mail (RN-A06). Limite do plano (RN-I02). */
  @Roles('admin', 'manager')
  @PlanLimit('users')
  @Post('pin-operator')
  async pinOperator(
    @CurrentUser() auth: AuthContext,
    @Body(new ZodValidationPipe(pinOperatorSchema)) dto: PinOperatorDto,
  ) {
    const user = await this.users.createPinOperator(auth.orgId, dto);
    return { user: toPublicUser(user) };
  }

  /** PATCH /v1/users/:id — papel, status, vínculos (só Admin). */
  @Roles('admin')
  @Patch(':id')
  async update(
    @CurrentUser() auth: AuthContext,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(updateUserSchema)) dto: UpdateUserDto,
  ) {
    const user = await this.users.update(auth.orgId, id, dto);
    return { user: toPublicUser(user) };
  }

  /** POST /v1/users/:id/pseudonymize — eliminação de ex-funcionário (RN-J04). */
  @Roles('admin')
  @Post(':id/pseudonymize')
  async pseudonymize(@CurrentUser() auth: AuthContext, @Param('id') id: string) {
    const user = await this.users.pseudonymize(auth.orgId, auth.userId, id);
    return { user: toPublicUser(user) };
  }
}
