import {
  type CanActivate,
  type ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import type { Request } from 'express';
import { PrismaService } from '../../common/prisma/prisma.service';
import { TokensService } from '../auth/tokens.service';

/** Métodos que mutam estado — os únicos barrados no modo leitura. */
const WRITE_METHODS = new Set(['POST', 'PATCH', 'PUT', 'DELETE']);
/**
 * Rotas que DEVEM funcionar mesmo em modo leitura/arquivada: pagar para sair da
 * degradação (billing), autenticar (auth), receber webhooks e os direitos do
 * titular dos dados — export, exclusão de conta e pseudonimização (RN-J02/J04).
 */
const ALLOW = [/\/billing\//, /\/auth\//, /\/webhooks\//, /\/account/, /\/pseudonymize/];

/**
 * Enforcement global do modo leitura (RN-I03/I06): quando a conta não está
 * `active` (leitura por trial expirado + excesso, inadimplência ou arquivamento),
 * bloqueia toda mutação — "executa nada, vê tudo". GETs e rotas da allowlist
 * passam. Decodifica o próprio Bearer (roda antes do JwtAuthGuard); sem token
 * válido, deixa o guard da rota decidir. É global via APP_GUARD.
 */
@Injectable()
export class ReadOnlyGuard implements CanActivate {
  constructor(
    private readonly tokens: TokensService,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const req = ctx.switchToHttp().getRequest<Request>();
    if (!WRITE_METHODS.has(req.method)) return true;

    const url = req.originalUrl || req.url || '';
    if (ALLOW.some((re) => re.test(url))) return true;

    const header = req.headers.authorization;
    if (!header?.startsWith('Bearer ')) return true; // sem sessão → rota trata auth

    let orgId: string;
    try {
      orgId = this.tokens.verifyAccess(header.slice('Bearer '.length)).org;
    } catch {
      return true; // token inválido → JwtAuthGuard rejeita
    }

    const org = await this.prisma.organization.findUnique({
      where: { id: orgId },
      select: { accountStatus: true },
    });
    if (org && org.accountStatus !== 'active') {
      throw new ForbiddenException({
        type: 'account_read_only',
        title:
          org.accountStatus === 'archived'
            ? 'Conta arquivada por inadimplência — regularize o pagamento para reativar.'
            : 'Conta em modo leitura — assine ou regularize o pagamento para voltar a operar.',
      });
    }
    return true;
  }
}
