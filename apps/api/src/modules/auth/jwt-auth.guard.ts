import {
  type CanActivate,
  type ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import type { Request } from 'express';
import type { AuthContext } from '../../common/auth/current-user.decorator';
import { TokensService } from './tokens.service';

/**
 * Resolve o AuthContext a partir do access token `Bearer` e o anexa ao request.
 * O tenant nunca vem de parâmetro — só do token (doc 06 §1).
 */
@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(private readonly tokens: TokensService) {}

  canActivate(ctx: ExecutionContext): boolean {
    const req = ctx.switchToHttp().getRequest<Request & { auth?: AuthContext }>();
    const header = req.headers.authorization;
    if (!header?.startsWith('Bearer ')) {
      throw new UnauthorizedException({ type: 'missing_token', title: 'Autenticação exigida' });
    }
    try {
      const claims = this.tokens.verifyAccess(header.slice('Bearer '.length));
      req.auth = { userId: claims.sub, orgId: claims.org, role: claims.role };
      return true;
    } catch {
      throw new UnauthorizedException({
        type: 'invalid_token',
        title: 'Sessão inválida ou expirada',
      });
    }
  }
}
