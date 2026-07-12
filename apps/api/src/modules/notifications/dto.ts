import { z } from 'zod';

/** RN-H01 — preferência de canal por tipo de evento. */
export const setPrefSchema = z.object({
  eventType: z.string().min(1).max(64),
  push: z.boolean(),
  email: z.boolean(),
});
export type SetPrefDto = z.infer<typeof setPrefSchema>;

/** Inscrição de Web Push (formato do PushSubscription do browser). */
export const pushSubscribeSchema = z.object({
  endpoint: z.string().url(),
  keys: z.object({ p256dh: z.string().min(1), auth: z.string().min(1) }),
});
export type PushSubscribeDto = z.infer<typeof pushSubscribeSchema>;

export const pushUnsubscribeSchema = z.object({ endpoint: z.string().url() });
export type PushUnsubscribeDto = z.infer<typeof pushUnsubscribeSchema>;
