import { SetMetadata } from '@nestjs/common';
import type { LimitKind } from '@opsck/shared';

export const PLAN_LIMIT_KEY = 'plan_limit';

/**
 * Marca uma rota de criação para o `PlanLimitGuard` barrar quando o novo recurso
 * estouraria o limite do plano (RN-I02/I06). Ex.: `@PlanLimit('users')`.
 */
export const PlanLimit = (kind: LimitKind) => SetMetadata(PLAN_LIMIT_KEY, kind);
