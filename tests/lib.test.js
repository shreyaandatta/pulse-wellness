import { describe, expect, it } from 'vitest';
import { buildBackup, parseBackup } from '../src/lib/backup.js';
import { creditPurchase, freezeDay, reconcileWallet, SPARK_PACKS } from '../src/lib/economy.js';
import { SPARK_PACKS as SERVER_PACKS } from '../server/razorpay.js';
import { movingAverage, pearson } from '../src/lib/insights.js';
import { dayScore, goalsHit, pillarScores } from '../src/lib/score.js';
import { DEFAULT_GOALS, freshDay, migrate, normalizeWeights } from '../src/lib/storage.js';
import { bestStreak, currentStreak } from '../src/lib/streak.js';
import { addDays, lastNDays, todayKey } from '../src/lib/dates.js';
import { heightLabel, waterGoalLabel, weightLabel } from '../src/lib/units.js';

const good = () => ({ ...freshDay(), water: 2000, sleep: 8, steps: 8000, mood: 5, workouts: [{ minutes: 30 }] });

describe('score', () => {
  it('is 0 for an empty day and never above 100', () => {
    expect(dayScore(freshDay(), DEFAULT_GOALS)).toBe(0);
    expect(dayScore({ ...good(), water: 1e6, steps: 1e6 }, DEFAULT_GOALS)).toBeLessThanOrEqual(100);
  });
  it('penalises sleeping too long as well as too little', () => {
    const s = (sleep) => pillarScores({ ...freshDay(), sleep }, DEFAULT_GOALS).sleep;
    expect([s(8), s(6), s(10), s(2)]).toEqual([1, 0.5, 0.5, 0]);
  });
  it('counts goals', () => expect(goalsHit(good(), DEFAULT_GOALS)).toMatchObject({ hit: 4, total: 5 }));
});

describe('streak', () => {
  const t = todayKey();
  const state = (days, wallet) => ({ ...migrate({ days, wallet }) });
  it('gives today grace and stops at a gap', () => {
    const s = state({ [addDays(t, -1)]: good(), [addDays(t, -2)]: good(), [addDays(t, -4)]: good() });
    expect(currentStreak(s)).toBe(2);
    expect(bestStreak(s)).toBe(2);
  });
  it('is bridged by a freeze', () => {
    const s = state({ [addDays(t, -1)]: good(), [addDays(t, -3)]: good() }, { frozenDays: [addDays(t, -2)] });
    expect(currentStreak(s)).toBe(3);
  });
});

describe('economy', () => {
  it('never pays twice for the same data', () => {
    const s = migrate({ days: { [todayKey()]: good() } });
    const a = reconcileWallet(s, false);
    expect(a.credited).toBeGreaterThan(0);
    expect(reconcileWallet({ ...s, wallet: a.wallet }, false).credited).toBe(0);
  });
  it('credits a payment id once', () => {
    const a = creditPurchase(migrate({}).wallet, 500, 'pay_1');
    expect(a.wallet.balance).toBe(500);
    expect(creditPurchase(a.wallet, 500, 'pay_1').ok).toBe(false);
  });
  it('cannot freeze without a freeze', () => expect(freezeDay(migrate({}).wallet, todayKey()).ok).toBe(false));
  it('shows the prices the server charges', () => {
    for (const p of SPARK_PACKS) expect(SERVER_PACKS[p.id]).toEqual({ amount: p.amount, sparks: p.sparks });
    expect(Object.keys(SERVER_PACKS)).toHaveLength(SPARK_PACKS.length);
  });
});

describe('backup', () => {
  it('restores everything it saved', () => {
    const s = migrate({
      days: { '2026-01-01': good() }, foods: [{ id: 'f' }], trackers: [{ id: 't' }],
      weights: { '2026-01-01': 70.5 }, wallet: { balance: 42, owned: ['accent-ocean'] }, cycle: { starts: ['2026-01-01'] },
    });
    expect(parseBackup(JSON.stringify(buildBackup(s)))).toEqual(s);
  });
  it('rejects other files', () => {
    expect(() => parseBackup('nope')).toThrow(/JSON/);
    expect(() => parseBackup('{}')).toThrow(/backup/);
  });
  it('drops malformed weights', () => expect(normalizeWeights({ x: 1, '2026-01-01': -1, '2026-01-02': '60' })).toEqual({ '2026-01-02': 60 }));
});

describe('helpers', () => {
  it('crosses month ends', () => {
    expect(addDays('2026-02-28', 1)).toBe('2026-03-01');
    expect(lastNDays(3, '2026-01-01')).toEqual(['2025-12-30', '2025-12-31', '2026-01-01']);
  });
  it('labels units', () => {
    expect([weightLabel(70, 'metric'), heightLabel(175, 'imperial'), waterGoalLabel(2500, 'metric')]).toEqual(['70 kg', "5'9\"", '2.5 L']);
  });
  it('computes statistics', () => {
    expect(pearson([1, 2, 3, 4, 5, 6], [2, 4, 6, 8, 10, 12])).toBeCloseTo(1);
    expect(movingAverage([1, 2, 3], 1)).toEqual([1, 2, 3]);
  });
});
