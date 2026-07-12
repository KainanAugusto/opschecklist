import { describe, expect, it } from 'vitest';
import { deriveAccountState, exceededLimits, planLimits, type Usage } from './billing';

const zero: Usage = { units: 1, activeChecklists: 1, users: 1 };
const NOW = new Date('2026-07-12T12:00:00Z');
const daysAgo = (n: number) => new Date(NOW.getTime() - n * 24 * 60 * 60 * 1000);
const daysAhead = (n: number) => new Date(NOW.getTime() + n * 24 * 60 * 60 * 1000);

describe('planLimits (RN-I02)', () => {
  it('Free tem tetos e sem export PDF', () => {
    const l = planLimits('free');
    expect(l).toMatchObject({
      maxUnits: 1,
      maxActiveChecklists: 3,
      maxUsers: 5,
      historyDays: 7,
      pdfExport: false,
    });
  });
  it('Pro é ilimitado e com relatórios agendados', () => {
    const l = planLimits('pro');
    expect(l.maxUsers).toBeNull();
    expect(l.pdfExport).toBe(true);
    expect(l.scheduledReports).toBe(true);
  });
});

describe('exceededLimits (RN-I02)', () => {
  it('marca cada limite estourado do Free', () => {
    expect(exceededLimits('free', { units: 2, activeChecklists: 4, users: 6 })).toEqual([
      'units',
      'activeChecklists',
      'users',
    ]);
  });
  it('Pro nunca estoura (ilimitado)', () => {
    expect(exceededLimits('pro', { units: 99, activeChecklists: 99, users: 99 })).toEqual([]);
  });
});

describe('deriveAccountState — trial (RN-I03)', () => {
  it('trial vigente: ativo no plano concedido', () => {
    const s = deriveAccountState({ plan: 'pro', trialEndsAt: daysAhead(3), usage: zero, now: NOW });
    expect(s).toMatchObject({ plan: 'pro', status: 'active', reason: 'trial' });
  });

  it('trial expirado dentro dos limites do Free → degrada para Free, ativo', () => {
    const s = deriveAccountState({ plan: 'pro', trialEndsAt: daysAgo(1), usage: zero, now: NOW });
    expect(s).toMatchObject({
      plan: 'free',
      status: 'active',
      reason: 'trial_expired',
      exceeded: [],
    });
  });

  it('trial expirado excedendo limites do Free → modo leitura (RN-I03)', () => {
    const s = deriveAccountState({
      plan: 'pro',
      trialEndsAt: daysAgo(1),
      usage: { units: 2, activeChecklists: 9, users: 12 },
      now: NOW,
    });
    expect(s.plan).toBe('free');
    expect(s.status).toBe('read_only');
    expect(s.reason).toBe('over_limit');
    expect(s.exceeded).toContain('activeChecklists');
  });
});

describe('deriveAccountState — assinatura paga (RN-I01)', () => {
  it('active: opera no plano assinado sem tetos', () => {
    const s = deriveAccountState({
      plan: 'pro',
      subscriptionStatus: 'active',
      usage: { units: 10, activeChecklists: 40, users: 30 },
      now: NOW,
    });
    expect(s).toMatchObject({ plan: 'pro', status: 'active', exceeded: [] });
  });
});

describe('deriveAccountState — inadimplência (RN-I05)', () => {
  it('past_due dentro do dunning (14d): segue ativo com aviso', () => {
    const s = deriveAccountState({
      plan: 'pro',
      subscriptionStatus: 'past_due',
      pastDueSince: daysAgo(5),
      usage: zero,
      now: NOW,
    });
    expect(s).toMatchObject({ status: 'active', reason: 'dunning' });
  });

  it('past_due além do dunning → modo leitura', () => {
    const s = deriveAccountState({
      plan: 'pro',
      subscriptionStatus: 'past_due',
      pastDueSince: daysAgo(15),
      usage: zero,
      now: NOW,
    });
    expect(s).toMatchObject({ status: 'read_only', reason: 'dunning' });
  });

  it('modo leitura além de 60d → conta arquivada', () => {
    const s = deriveAccountState({
      plan: 'pro',
      subscriptionStatus: 'unpaid',
      pastDueSince: daysAgo(80),
      readOnlySince: daysAgo(61),
      usage: zero,
      now: NOW,
    });
    expect(s).toMatchObject({ status: 'archived', reason: 'archived' });
  });
});

describe('deriveAccountState — cancelada/sem plano (RN-I04)', () => {
  it('cancelada dentro dos limites → Free ativo', () => {
    const s = deriveAccountState({
      plan: 'free',
      subscriptionStatus: 'canceled',
      usage: zero,
      now: NOW,
    });
    expect(s).toMatchObject({ plan: 'free', status: 'active' });
  });

  it('cancelada excedendo limites → modo leitura', () => {
    const s = deriveAccountState({
      plan: 'free',
      subscriptionStatus: 'canceled',
      usage: { units: 1, activeChecklists: 5, users: 3 },
      now: NOW,
    });
    expect(s).toMatchObject({ status: 'read_only', reason: 'over_limit' });
  });
});
