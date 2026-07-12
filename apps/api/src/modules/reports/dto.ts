import { z } from 'zod';

/** Filtros do export de histórico (S06.3). Datas locais YYYY-MM-DD. */
export const historyReportSchema = z.object({
  from: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  to: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  units: z.array(z.string()).optional(),
  sector: z.string().optional(),
});
export type HistoryReportDto = z.infer<typeof historyReportSchema>;
