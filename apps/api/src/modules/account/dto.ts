import { z } from 'zod';

/** Exclusão de conta com dupla confirmação (RN-J02): confirmar digitando o slug. */
export const deleteAccountSchema = z.object({
  confirmation: z.string().min(1),
});
export type DeleteAccountDto = z.infer<typeof deleteAccountSchema>;
