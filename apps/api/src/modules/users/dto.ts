import { z } from 'zod';

/** RN-A05 — convite por e-mail (papel manager/operator; admin não se convida). */
export const inviteSchema = z.object({
  email: z.string().email().toLowerCase(),
  role: z.enum(['manager', 'operator']),
  unitIds: z.array(z.string().uuid()).default([]),
});
export type InviteDto = z.infer<typeof inviteSchema>;

/** Aceite do convite: o convidado define nome e senha. */
export const acceptInviteSchema = z.object({
  token: z.string().min(16),
  name: z.string().trim().min(1).max(120),
  password: z.string().min(8).max(200),
});
export type AcceptInviteDto = z.infer<typeof acceptInviteSchema>;

/** RN-A06 — operador sem e-mail: nome + PIN de 4–6 dígitos, vinculado a uma unidade. */
export const pinOperatorSchema = z.object({
  name: z.string().trim().min(1).max(120),
  unitId: z.string().uuid(),
  pin: z.string().regex(/^\d{4,6}$/, 'PIN deve ter de 4 a 6 dígitos'),
});
export type PinOperatorDto = z.infer<typeof pinOperatorSchema>;

/** Atualização de usuário: papel, status e vínculos de unidade (RN-A02/A04). */
export const updateUserSchema = z
  .object({
    name: z.string().trim().min(1).max(120).optional(),
    role: z.enum(['admin', 'manager', 'operator']).optional(),
    status: z.enum(['active', 'inactive']).optional(),
    unitIds: z.array(z.string().uuid()).optional(),
  })
  .refine((v) => Object.keys(v).length > 0, 'nada para atualizar');
export type UpdateUserDto = z.infer<typeof updateUserSchema>;
