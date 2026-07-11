import { describe, expect, it } from 'vitest';
import type { Recurrence } from '@opsck/shared';
import { computeOccurrences } from './recurrence';

const SP = 'America/Sao_Paulo'; // UTC-3, sem DST
const NY = 'America/New_York'; // com DST

function daily(occurrences: Recurrence['occurrences']): Recurrence {
  return { type: 'daily', occurrences, pauseDates: [] };
}

describe('computeOccurrences (RN-D01–D04, fuso RN-B03)', () => {
  it('diário, 1 ocorrência/dia', () => {
    const occ = computeOccurrences({
      recurrence: daily([{ label: 'Abertura', window: { start: '06:00', end: '09:00' } }]),
      toleranceMinutes: 240,
      timezone: SP,
      from: new Date('2026-07-15T00:00:00Z'),
      to: new Date('2026-07-18T00:00:00Z'),
    });
    expect(occ).toHaveLength(3); // 15, 16, 17
    expect(occ[0]?.scheduledDate).toBe('2026-07-15');
    // 06:00 em SP (UTC-3) = 09:00Z
    expect(occ[0]?.windowOpensAt.toISOString()).toBe('2026-07-15T09:00:00.000Z');
    // tolerância de 4h após o fechamento (09:00 local = 12:00Z) → 16:00Z
    expect(occ[0]?.expiresAt.toISOString()).toBe('2026-07-15T16:00:00.000Z');
  });

  it('diário, N ocorrências/dia (turnos)', () => {
    const occ = computeOccurrences({
      recurrence: daily([
        { label: 'Turno manhã', window: { start: '06:00', end: '09:00' } },
        { label: 'Turno noite', window: { start: '18:00', end: '21:00' } },
      ]),
      toleranceMinutes: 120,
      timezone: SP,
      from: new Date('2026-07-15T00:00:00Z'),
      to: new Date('2026-07-17T00:00:00Z'),
    });
    expect(occ).toHaveLength(4); // 2 dias × 2 turnos
    expect(occ.map((o) => o.occurrenceLabel)).toEqual([
      'Turno manhã',
      'Turno noite',
      'Turno manhã',
      'Turno noite',
    ]);
  });

  it('semanal: só nos dias marcados (seg=1, qua=3, sex=5)', () => {
    const rec: Recurrence = {
      type: 'weekly',
      weekdays: [1, 3, 5],
      occurrences: [{ label: 'X', window: { start: '08:00', end: '10:00' } }],
      pauseDates: [],
    };
    // 2026-07-13 é uma segunda-feira.
    const occ = computeOccurrences({
      recurrence: rec,
      toleranceMinutes: 60,
      timezone: SP,
      from: new Date('2026-07-13T00:00:00Z'),
      to: new Date('2026-07-20T00:00:00Z'),
    });
    // seg 13, qua 15, sex 17 → 3 ocorrências
    expect(occ.map((o) => o.scheduledDate)).toEqual(['2026-07-13', '2026-07-15', '2026-07-17']);
  });

  it('mensal: só no dia do mês', () => {
    const rec: Recurrence = {
      type: 'monthly',
      dayOfMonth: 15,
      occurrences: [{ label: 'Mensal', window: { start: '10:00', end: '11:00' } }],
      pauseDates: [],
    };
    const occ = computeOccurrences({
      recurrence: rec,
      toleranceMinutes: 60,
      timezone: SP,
      from: new Date('2026-07-01T00:00:00Z'),
      to: new Date('2026-08-31T00:00:00Z'),
    });
    expect(occ.map((o) => o.scheduledDate)).toEqual(['2026-07-15', '2026-08-15']);
  });

  it('janela cruzando meia-noite (RN-D03): fecha no dia seguinte', () => {
    const occ = computeOccurrences({
      recurrence: daily([{ label: 'Noturno', window: { start: '22:00', end: '06:00' } }]),
      toleranceMinutes: 60,
      timezone: SP,
      from: new Date('2026-07-15T00:00:00Z'),
      to: new Date('2026-07-17T00:00:00Z'),
    });
    const dia15 = occ.find((o) => o.scheduledDate === '2026-07-15');
    expect(dia15).toBeDefined();
    const deltaMs = dia15!.windowClosesAt.getTime() - dia15!.windowOpensAt.getTime();
    expect(deltaMs).toBe(8 * 60 * 60 * 1000); // 22:00 → 06:00 = 8h
  });

  it('datas de pausa são puladas', () => {
    const rec = daily([{ label: 'X', window: { start: '06:00', end: '09:00' } }]);
    rec.pauseDates = ['2026-07-16'];
    const occ = computeOccurrences({
      recurrence: rec,
      toleranceMinutes: 60,
      timezone: SP,
      from: new Date('2026-07-15T00:00:00Z'),
      to: new Date('2026-07-18T00:00:00Z'),
    });
    expect(occ.map((o) => o.scheduledDate)).toEqual(['2026-07-15', '2026-07-17']); // 16 pulado
  });

  it('DST: a mesma hora de parede mapeia para UTC diferente após a virada', () => {
    // America/New_York: DST começa 2026-03-08 02:00 (EST UTC-5 → EDT UTC-4).
    const occ = computeOccurrences({
      recurrence: daily([{ label: 'Abertura', window: { start: '08:00', end: '09:00' } }]),
      toleranceMinutes: 60,
      timezone: NY,
      from: new Date('2026-03-07T00:00:00Z'),
      to: new Date('2026-03-10T00:00:00Z'),
    });
    const d07 = occ.find((o) => o.scheduledDate === '2026-03-07');
    const d08 = occ.find((o) => o.scheduledDate === '2026-03-08');
    // 08:00 EST = 13:00Z ; 08:00 EDT = 12:00Z
    expect(d07?.windowOpensAt.toISOString()).toBe('2026-03-07T13:00:00.000Z');
    expect(d08?.windowOpensAt.toISOString()).toBe('2026-03-08T12:00:00.000Z');
  });
});
