/**
 * splitBundle's rules, unit-tested without AWS (W2b).
 *
 * The thing worth protecting here is that a split can never invent goods and
 * can never empty a bundle. Both would corrupt §5's invariant indirectly: the
 * first by committing stock the hub does not hold, the second by leaving a
 * zero-line bundle on the board that buildClaimTransaction refuses to claim.
 */
import { describe, it, expect } from 'vitest';
import {
  splitLines,
  buildSplitTransaction,
  mapSplitCancellation,
  SPLIT_CANCELLATION_MAP,
  type SplitPlan,
} from '../transaction.js';
import type { LineItem } from '../../../../packages/domain/src/index.js';

const BLANKETS: LineItem = { category: 'BLANKET', size: 'ADULT', qty: 25 };
const JACKETS: LineItem = { category: 'JACKET', size: 'CHILD', qty: 10 };

const plan = (p: SplitPlan | string): SplitPlan => {
  if (typeof p === 'string') throw new Error(`expected a plan, got refusal: ${p}`);
  return p;
};

describe('splitLines — what may be carved off', () => {
  it('takes part of a single line and leaves the rest', () => {
    const p = plan(splitLines([BLANKETS], [{ category: 'BLANKET', size: 'ADULT', qty: 10 }]));
    expect(p.taken).toEqual([{ category: 'BLANKET', size: 'ADULT', qty: 10 }]);
    expect(p.remainder).toEqual([{ category: 'BLANKET', size: 'ADULT', qty: 15 }]);
    expect(p.takenQty).toBe(10);
    expect(p.remainderQty).toBe(15);
  });

  it('conserves every unit: taken + remainder == original, per SKU', () => {
    const p = plan(
      splitLines([BLANKETS, JACKETS], [
        { category: 'BLANKET', size: 'ADULT', qty: 7 },
        { category: 'JACKET', size: 'CHILD', qty: 4 },
      ]),
    );
    const total = (ls: LineItem[]) => ls.reduce((s, l) => s + l.qty, 0);
    expect(total(p.taken) + total(p.remainder)).toBe(35);
    const bySku = (ls: LineItem[], c: string, z: string) =>
      ls.find((l) => l.category === c && l.size === z)?.qty ?? 0;
    expect(bySku(p.taken, 'BLANKET', 'ADULT') + bySku(p.remainder, 'BLANKET', 'ADULT')).toBe(25);
    expect(bySku(p.taken, 'JACKET', 'CHILD') + bySku(p.remainder, 'JACKET', 'CHILD')).toBe(10);
  });

  it('can take a whole line while other lines remain', () => {
    const p = plan(splitLines([BLANKETS, JACKETS], [{ category: 'JACKET', size: 'CHILD', qty: 10 }]));
    expect(p.taken).toEqual([JACKETS]);
    expect(p.remainder).toEqual([BLANKETS]);
  });

  it('refuses a SKU the bundle does not hold — a split cannot invent goods', () => {
    const r = splitLines([BLANKETS], [{ category: 'SLEEPING_BAG', size: 'ADULT', qty: 1 }]);
    expect(typeof r).toBe('string');
    expect(String(r)).toMatch(/holds no sleeping bag/i);
  });

  it('refuses more than the bundle holds, and names both numbers', () => {
    const r = splitLines([BLANKETS], [{ category: 'BLANKET', size: 'ADULT', qty: 26 }]);
    expect(String(r)).toContain('25');
    expect(String(r)).toContain('26');
  });

  it('refuses taking everything — that is a rename, not a split', () => {
    const r = splitLines([BLANKETS], [{ category: 'BLANKET', size: 'ADULT', qty: 25 }]);
    expect(String(r)).toMatch(/leave something behind/i);
  });

  it('refuses taking everything across several lines too', () => {
    const r = splitLines([BLANKETS, JACKETS], [
      { category: 'BLANKET', size: 'ADULT', qty: 25 },
      { category: 'JACKET', size: 'CHILD', qty: 10 },
    ]);
    expect(String(r)).toMatch(/leave something behind/i);
  });

  it('merges duplicate lines in the request before checking the total', () => {
    // 15 + 15 = 30 > 25. Checked after merging, or the bundle goes negative.
    const r = splitLines([BLANKETS], [
      { category: 'BLANKET', size: 'ADULT', qty: 15 },
      { category: 'BLANKET', size: 'ADULT', qty: 15 },
    ]);
    expect(String(r)).toContain('30');
  });

  it('keeps the original line order on both halves', () => {
    const p = plan(
      splitLines([JACKETS, BLANKETS], [
        { category: 'BLANKET', size: 'ADULT', qty: 1 },
        { category: 'JACKET', size: 'CHILD', qty: 1 },
      ]),
    );
    expect(p.taken.map((l) => l.category)).toEqual(['JACKET', 'BLANKET']);
    expect(p.remainder.map((l) => l.category)).toEqual(['JACKET', 'BLANKET']);
  });
});

describe('buildSplitTransaction — the three items and their conditions', () => {
  const p = plan(splitLines([BLANKETS, JACKETS], [{ category: 'JACKET', size: 'CHILD', qty: 4 }]));
  const tx = buildSplitTransaction({
    hubId: 'H-OKHLA-3',
    city: 'DELHI_NCR',
    bundleId: 'B-4F2',
    expectedVersion: 3,
    newBundleId: 'B-9TT',
    plan: p,
    actor: 'kinjal',
    eventId: 'evt-1',
    now: '2026-12-19T12:00:00.000Z',
    tableName: 'BlanketRun',
    originalCreatedAt: '2026-12-18T09:00:00.000Z',
  });
  const items = tx.TransactItems ?? [];

  it('is exactly three items, in the mapped order', () => {
    expect(items).toHaveLength(3);
    expect(SPLIT_CANCELLATION_MAP).toHaveLength(3);
  });

  it('[0] holds the original to AVAILABLE and its exact version', () => {
    const u = items[0]?.Update;
    expect(u?.ConditionExpression).toBe('#status = :available AND #version = :expVer');
    expect(u?.ExpressionAttributeValues?.[':expVer']).toBe(3);
    expect(u?.ExpressionAttributeValues?.[':totalQty']).toBe(31);
  });

  it('[0] rewrites GSI1SK so the board sorts it under a category it still holds', () => {
    const u = items[0]?.Update;
    expect(u?.ExpressionAttributeValues?.[':gsk']).toBe('BLANKET#2026-12-19T12:00:00.000Z');
  });

  it('[1] refuses to overwrite an existing bundle, and records its parent', () => {
    const put = items[1]?.Put;
    expect(put?.ConditionExpression).toBe('attribute_not_exists(PK)');
    expect(put?.Item?.['splitFrom']).toBe('B-4F2');
    expect(put?.Item?.['status']).toBe('AVAILABLE');
    expect(put?.Item?.['version']).toBe(0);
    expect(put?.Item?.['totalQty']).toBe(4);
  });

  it('[2] writes a BUNDLE_SPLIT event with a zero delta — no stock moved', () => {
    const put = items[2]?.Put;
    expect(put?.Item?.['type']).toBe('BUNDLE_SPLIT');
    expect(put?.Item?.['delta']).toBe(0);
  });

  it('touches no STOCK# row at all', () => {
    const keys = items.map((i) => String(i.Update?.Key?.['SK'] ?? i.Put?.Item?.['SK'] ?? ''));
    expect(keys.some((k) => k.startsWith('STOCK#'))).toBe(false);
  });

  it('throws rather than write a bundle with no line items', () => {
    expect(() =>
      buildSplitTransaction({
        hubId: 'H', city: 'C', bundleId: 'B', expectedVersion: 0, newBundleId: 'B2',
        plan: { taken: [], remainder: [BLANKETS], takenQty: 0, remainderQty: 25 },
        eventId: 'e', now: 'n', tableName: 'T', originalCreatedAt: 'c',
      }),
    ).toThrow(/line items/i);
  });
});

describe('mapSplitCancellation — the index is the error code', () => {
  it('item 0 means somebody else got there first', () => {
    expect(mapSplitCancellation([{ Code: 'ConditionalCheckFailed' }, { Code: 'None' }, { Code: 'None' }]))
      .toEqual({ index: 0, code: 'ALREADY_CLAIMED' });
  });

  it('item 1 means the new code collided', () => {
    expect(mapSplitCancellation([{ Code: 'None' }, { Code: 'ConditionalCheckFailed' }, { Code: 'None' }]))
      .toEqual({ index: 1, code: 'RUN_ALREADY_EXISTS' });
  });

  it('a clean list is not a condition failure', () => {
    expect(mapSplitCancellation([{ Code: 'None' }, { Code: 'None' }, { Code: 'None' }]).code)
      .toBe('STALE_VERSION');
  });

  it('no reasons at all still produces a typed code', () => {
    expect(mapSplitCancellation(undefined).code).toBe('STALE_VERSION');
  });
});
