import { createParamDecorator, type ExecutionContext } from '@nestjs/common';
import type { Role } from '@opsck/shared';

/** Contexto de autenticação resolvido pelo guard (doc 05 §3). */
export interface AuthContext {
  userId: string;
  orgId: string;
  role: Role;
}

/** Injeta o AuthContext do request em um parâmetro do handler. */
export const CurrentUser = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): AuthContext => {
    const req = ctx.switchToHttp().getRequest<{ auth?: AuthContext }>();
    if (!req.auth) throw new Error('AuthContext ausente — rota sem JwtAuthGuard?');
    return req.auth;
  },
);
