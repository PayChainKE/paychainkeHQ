import { chooseAffordable, lastCutoff, nextCutoff, settlementDay } from '../services/stellarBatchService.js';
import { getSettlementRule } from '../services/stellarSettlementService.js';

describe('23:59 Nairobi cutoff', () => {
  test.each([
    ['at 23:58:59 it is still yesterday\'s', '2026-12-30T20:58:59Z', '2026-12-29T20:59:00.000Z', '2026-12-29'],
    ['at 23:59:00 today is due', '2026-12-30T20:59:00Z', '2026-12-30T20:59:00.000Z', '2026-12-30'],
    ['just after midnight in Nairobi', '2026-12-30T21:05:00Z', '2026-12-30T20:59:00.000Z', '2026-12-30'],
    ['after a night of downtime', '2026-12-31T06:00:00Z', '2026-12-30T20:59:00.000Z', '2026-12-30'],
    ['across a new year', '2026-12-31T22:00:00Z', '2026-12-31T20:59:00.000Z', '2026-12-31'],
  ])('%s', (_, now, cutoff, day) => {
    expect(lastCutoff(new Date(now)).toISOString()).toBe(cutoff);
    expect(settlementDay(cutoff)).toBe(day);
  });
  test('the next one is a day later', () => {
    expect(nextCutoff(new Date('2026-12-30T10:00:00Z')).toISOString()).toBe('2026-12-30T20:59:00.000Z');
  });
});

test('only as much as the balance covers is converted', () => {
  const entries = [{ kesAmount: 100.1 }, { kesAmount: 500 }, { kesAmount: 50.2 }];
  const { take, short, total } = chooseAffordable(entries, 150.3);
  expect(take.map((e) => e.kesAmount)).toEqual([100.1, 50.2]);
  expect(short.map((e) => e.kesAmount)).toEqual([500]);
  expect(total).toBe(150.3);
});

test('merchants without a schedule stay on instant', () => {
  expect(getSettlementRule({ settlementRule: { enabled: true, stellarSharePercent: 20 } }).schedule).toBe('instant');
  expect(getSettlementRule({ settlementRule: { enabled: true, stellarSharePercent: 20, schedule: 'daily' } }).schedule).toBe('daily');
});
