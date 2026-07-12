import { z } from 'zod';

/** RN-A07 — Gestor/Admin provisiona um dispositivo de quiosque vinculado a uma unidade. */
export const provisionDeviceSchema = z.object({
  unitId: z.string().uuid(),
  name: z.string().trim().min(1).max(120),
});
export type ProvisionDeviceDto = z.infer<typeof provisionDeviceSchema>;

/** Login de operador no quiosque: token do dispositivo + PIN de 4–6 dígitos (RN-A06/A07). */
export const kioskLoginSchema = z.object({
  deviceToken: z.string().min(1),
  pin: z.string().regex(/^\d{4,6}$/, 'PIN deve ter de 4 a 6 dígitos'),
});
export type KioskLoginDto = z.infer<typeof kioskLoginSchema>;
