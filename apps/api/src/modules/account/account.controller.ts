import { Body, Controller, Delete, Post, UseGuards } from '@nestjs/common';
import { CurrentUser, type AuthContext } from '../../common/auth/current-user.decorator';
import { Roles } from '../../common/auth/roles.decorator';
import { RolesGuard } from '../../common/auth/roles.guard';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { AccountService } from './account.service';
import { deleteAccountSchema, type DeleteAccountDto } from './dto';

/**
 * Conta e conformidade (E10, RN-J). Admin only. Export e exclusão continuam
 * acessíveis mesmo em modo leitura/arquivada (allowlist do ReadOnlyGuard) —
 * são direitos do titular dos dados (RN-J02).
 */
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('admin')
@Controller('account')
export class AccountController {
  constructor(private readonly account: AccountService) {}

  /** POST /v1/account/export — ZIP completo assíncrono (RN-J02). */
  @Post('export')
  export(@CurrentUser() auth: AuthContext) {
    return this.account.requestExport(auth.orgId, auth.userId);
  }

  /** DELETE /v1/account — exclusão com dupla confirmação (RN-J02). */
  @Delete()
  remove(
    @CurrentUser() auth: AuthContext,
    @Body(new ZodValidationPipe(deleteAccountSchema)) dto: DeleteAccountDto,
  ) {
    return this.account.deleteAccount(auth.orgId, auth.userId, dto.confirmation);
  }
}
