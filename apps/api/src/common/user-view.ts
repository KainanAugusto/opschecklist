import type { User } from '@prisma/client';

/** Vista pública do usuário — nunca expõe hashes de senha/PIN. */
export function toPublicUser(user: User) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    status: user.status,
    locale: user.locale,
    hasPin: user.pinHash != null,
  };
}
