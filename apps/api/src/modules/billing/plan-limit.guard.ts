import { type CanActivate, type ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import type { LimitKind } from '@opsck/shared';
import type { AuthContext } from '../../common/auth/current-user.decorator';
import { BillingService } from './billing.service';
import { PLAN_LIMIT_KEY } from './plan-limit.decorator';

/**
 * Barra a criação de recurso que estouraria o limite do plano (RN-I02/I06). Roda
 * DEPOIS do JwtAuthGuard (usa `req.auth`). Para `activeChecklists` (publicação),
 * calcula o total previsto a partir do corpo (0 publicações = despublicar, não
 * conta). Enforcement server-side — o cliente só exibe o estado.
 */
@Injectable()
export class PlanLimitGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly billing: BillingService,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const kind = this.reflector.getAllAndOverride<LimitKind | undefined>(PLAN_LIMIT_KEY, [
      ctx.getHandler(),
      ctx.getClass(),
    ]);
    if (!kind) return true;

    const req = ctx.switchToHttp().getRequest<Request & { auth?: AuthContext }>();
    const orgId = req.auth?.orgId;
    if (!orgId) return true; // sem contexto → JwtAuthGuard já rejeitou

    if (kind === 'activeChecklists') {
      const templateId = String(req.params.id ?? '');
      const publications = (req.body as { publications?: unknown[] } | undefined)?.publications;
      const willBeActive = Array.isArray(publications) && publications.length > 0;
      const projected = await this.billing.projectedActiveChecklists(
        orgId,
        templateId,
        willBeActive,
      );
      await this.billing.assertWithinLimit(orgId, 'activeChecklists', projected);
      return true;
    }

    // users/units: uso corrente + o que está sendo criado agora.
    const usage = await this.billing.getUsage(orgId);
    const projected = (kind === 'users' ? usage.users : usage.units) + 1;
    await this.billing.assertWithinLimit(orgId, kind, projected);
    return true;
  }
}
