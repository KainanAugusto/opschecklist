import { z } from 'zod';
import { RecurrenceType } from '../enums';

/**
 * Forma JSONB de `schedules.recurrence` (RN-D01–D03).
 * Janela pode cruzar meia-noite (turno noturno) — não validamos start<end.
 */

/** "HH:mm" 24h. */
export const timeOfDay = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'hora deve estar no formato HH:mm');

/** Janela de execução: abertura e limite (RN-D03). */
export const executionWindow = z.object({
  start: timeOfDay,
  end: timeOfDay,
});

/** Uma ocorrência dentro do dia (ex.: um turno), cada uma com janela própria (RN-D02). */
export const occurrence = z.object({
  label: z.string().min(1),
  window: executionWindow,
});

export const recurrenceSchema = z
  .object({
    type: RecurrenceType,
    occurrences: z.array(occurrence).min(1), // N ocorrências/dia
    weekdays: z.array(z.number().int().min(0).max(6)).optional(), // 0=domingo (weekly)
    dayOfMonth: z.number().int().min(1).max(31).optional(), // monthly
    pauseDates: z.array(z.string().date()).default([]), // datas de pausa/feriado (RN-D02)
  })
  .superRefine((r, ctx) => {
    if (r.type === 'weekly' && (!r.weekdays || r.weekdays.length === 0)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'recorrência semanal exige weekdays',
        path: ['weekdays'],
      });
    }
    if (r.type === 'monthly' && r.dayOfMonth == null) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'recorrência mensal exige dayOfMonth',
        path: ['dayOfMonth'],
      });
    }
  });

export type ExecutionWindow = z.infer<typeof executionWindow>;
export type Occurrence = z.infer<typeof occurrence>;
export type Recurrence = z.infer<typeof recurrenceSchema>;
