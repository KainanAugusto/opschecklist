import {
  type CanActivate,
  type ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Role } from '@opsck/shared';
import { ROLES_KEY } from './roles.decorator';
import type { AuthContext } from './current-user.decorator';

/** Aplica @Roles. Deve rodar DEPOIS do JwtAuthGuard (que popula req.auth). */
@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(ctx: ExecutionContext): boolean {
    const required = this.reflector.getAllAndOverride<Role[] | undefined>(ROLES_KEY, [
      ctx.getHandler(),
      ctx.getClass(),
    ]);
    if (!required || required.length === 0) return true;

    const req = ctx.switchToHttp().getRequest<{ auth?: AuthContext }>();
    if (!req.auth || !required.includes(req.auth.role)) {
      throw new ForbiddenException({ type: 'forbidden', title: 'Permissão insuficiente' });
    }
    return true;
  }
}
