import { DateTime } from 'luxon';
import type { Recurrence } from '@opsck/shared';

/**
 * Motor de recorrência (RN-D01–D04). Toda janela/prazo é calculado no FUSO DA
 * UNIDADE (RN-B03) e convertido para UTC — luxon cuida de DST. Puro e testável.
 */

export interface Occurrence {
  /** Data local (fuso da unidade) da ocorrência: 'YYYY-MM-DD'. */
  scheduledDate: string;
  occurrenceLabel: string;
  /** Instantes em UTC. `windowClosesAt` pode ser no dia seguinte (cruza meia-noite). */
  windowOpensAt: Date;
  windowClosesAt: Date;
  expiresAt: Date;
}

export interface ComputeParams {
  recurrence: Recurrence;
  toleranceMinutes: number;
  timezone: string;
  /** Considera ocorrências cuja abertura cai em [from, to) (UTC). */
  from: Date;
  to: Date;
}

function parseTime(hhmm: string): { hour: number; minute: number } {
  const [h, m] = hhmm.split(':').map(Number);
  return { hour: h ?? 0, minute: m ?? 0 };
}

function matches(recurrence: Recurrence, day: DateTime): boolean {
  switch (recurrence.type) {
    case 'daily':
      return true;
    case 'weekly': {
      // luxon: 1=segunda..7=domingo. Nossa convenção: 0=domingo..6=sábado.
      const dow = day.weekday % 7;
      return (recurrence.weekdays ?? []).includes(dow);
    }
    case 'monthly':
      return day.day === recurrence.dayOfMonth;
  }
}

export function computeOccurrences(params: ComputeParams): Occurrence[] {
  const { recurrence, toleranceMinutes, timezone, from, to } = params;
  const pause = new Set(recurrence.pauseDates ?? []);
  const results: Occurrence[] = [];

  const startDay = DateTime.fromJSDate(from, { zone: timezone }).startOf('day');
  const endDay = DateTime.fromJSDate(to, { zone: timezone }).endOf('day');

  for (let day = startDay; day <= endDay; day = day.plus({ days: 1 })) {
    const dateStr = day.toISODate();
    if (!dateStr || pause.has(dateStr) || !matches(recurrence, day)) continue;

    for (const occ of recurrence.occurrences) {
      const s = parseTime(occ.window.start);
      const e = parseTime(occ.window.end);
      const opens = day.set({ hour: s.hour, minute: s.minute, second: 0, millisecond: 0 });
      let closes = day.set({ hour: e.hour, minute: e.minute, second: 0, millisecond: 0 });
      if (closes <= opens) closes = closes.plus({ days: 1 }); // cruza meia-noite (RN-D03)

      const windowOpensAt = opens.toUTC().toJSDate();
      if (windowOpensAt < from || windowOpensAt >= to) continue;

      results.push({
        scheduledDate: dateStr,
        occurrenceLabel: occ.label,
        windowOpensAt,
        windowClosesAt: closes.toUTC().toJSDate(),
        expiresAt: closes.plus({ minutes: toleranceMinutes }).toUTC().toJSDate(),
      });
    }
  }

  results.sort((a, b) => a.windowOpensAt.getTime() - b.windowOpensAt.getTime());
  return results;
}
