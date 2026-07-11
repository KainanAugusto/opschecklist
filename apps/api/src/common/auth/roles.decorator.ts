import { SetMetadata } from '@nestjs/common';
import type { Role } from '@opsck/shared';

export const ROLES_KEY = 'roles';

/** Restringe uma rota a papéis específicos (RN-A02). Ex.: @Roles('admin','manager'). */
export const Roles = (...roles: Role[]) => SetMetadata(ROLES_KEY, roles);
