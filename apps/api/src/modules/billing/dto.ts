import { z } from 'zod';

/** Início de checkout para assinar/trocar de plano (S08.1). Free não é comprável. */
export const checkoutSchema = z.object({
  plan: z.enum(['starter', 'pro']),
});
export type CheckoutDto = z.infer<typeof checkoutSchema>;
