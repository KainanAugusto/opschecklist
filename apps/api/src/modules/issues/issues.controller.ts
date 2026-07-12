import { Body, Controller, Get, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { CurrentUser, type AuthContext } from '../../common/auth/current-user.decorator';
import { Roles } from '../../common/auth/roles.decorator';
import { RolesGuard } from '../../common/auth/roles.guard';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { IssuesService } from './issues.service';
import {
  assignIssueSchema,
  cancelIssueSchema,
  openIssueSchema,
  resolveIssueSchema,
  type AssignIssueDto,
  type CancelIssueDto,
  type OpenIssueDto,
  type ResolveIssueDto,
} from './dto';

@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('issues')
export class IssuesController {
  constructor(private readonly issues: IssuesService) {}

  /** GET /v1/issues — lista (Operador vê só as suas; Gestor/Admin veem todas). */
  @Get()
  async list(
    @CurrentUser() auth: AuthContext,
    @Query('status') status?: string,
    @Query('severity') severity?: string,
    @Query('unit') unitId?: string,
    @Query('overdue') overdue?: string,
    @Query('mine') mine?: string,
  ) {
    const data = await this.issues.list(
      auth.orgId,
      { userId: auth.userId, role: auth.role },
      { status, severity, unitId, overdue: overdue === 'true', mine: mine === 'true' },
    );
    return { data };
  }

  /** GET /v1/issues/:id — detalhe com origem, evidências e histórico. */
  @Get(':id')
  detail(@CurrentUser() auth: AuthContext, @Param('id') id: string) {
    return this.issues.getDetail(auth.orgId, id);
  }

  /** POST /v1/issues — abertura manual (Gestor/Admin, RN-G01). */
  @Post()
  @Roles('admin', 'manager')
  open(
    @CurrentUser() auth: AuthContext,
    @Body(new ZodValidationPipe(openIssueSchema)) dto: OpenIssueDto,
  ) {
    return this.issues.open(auth.orgId, auth.userId, dto);
  }

  /** PATCH /v1/issues/:id/assign — responsável + prazo (Gestor/Admin, RN-G04). */
  @Patch(':id/assign')
  @Roles('admin', 'manager')
  assign(
    @CurrentUser() auth: AuthContext,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(assignIssueSchema)) dto: AssignIssueDto,
  ) {
    return this.issues.assign(auth.orgId, auth.userId, id, dto);
  }

  /** PATCH /v1/issues/:id/resolve — ação tomada + evidência (RN-G05). */
  @Patch(':id/resolve')
  resolve(
    @CurrentUser() auth: AuthContext,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(resolveIssueSchema)) dto: ResolveIssueDto,
  ) {
    return this.issues.resolve(auth.orgId, auth.userId, id, dto);
  }

  /** PATCH /v1/issues/:id/verify — quatro-olhos (Gestor/Admin, RN-G06). */
  @Patch(':id/verify')
  @Roles('admin', 'manager')
  verify(@CurrentUser() auth: AuthContext, @Param('id') id: string) {
    return this.issues.verify(auth.orgId, auth.userId, id);
  }

  /** PATCH /v1/issues/:id/cancel — justificativa obrigatória (Gestor/Admin). */
  @Patch(':id/cancel')
  @Roles('admin', 'manager')
  cancel(
    @CurrentUser() auth: AuthContext,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(cancelIssueSchema)) dto: CancelIssueDto,
  ) {
    return this.issues.cancel(auth.orgId, auth.userId, id, dto);
  }
}
