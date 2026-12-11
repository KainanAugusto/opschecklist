import { z } from 'zod';
import { syncBatchResponse } from './sync';

export const publicSyncResponse = syncBatchResponse.extend({
  receipt: z.object({
    id: z.string().regex(/^[a-f0-9]{16}$/),
    answers: z.record(z.string(), z.enum(['pass', 'fail'])),
    completedAt: z.string().datetime().nullable(),
    syncedAt: z.string().datetime(),
    acceptedIds: z.array(z.string().uuid()).max(200),
  }),
});
export type PublicSyncResponse = z.infer<typeof publicSyncResponse>;
