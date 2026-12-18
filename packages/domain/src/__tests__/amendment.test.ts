/**
 * OWNER: Parth (§9 shared duties — unit tests in packages/domain).
 * The second graded requirement is only as trustworthy as this diff.
 */
import { describe, it, expect } from 'vitest';
import { diffItems, describeDiff, isMaterial } from '../amendment.js';
import type { LineItem } from '../types.js';

const li = (category: LineItem['category'], size: LineItem['size'], qty: number): LineItem => ({
  category, size, qty,
});

describe('diffItems', () => {
  it('reports nothing when nothing changed', () => {
    const items = [li('BLANKET', 'ADULT', 40)];
    expect(diffItems(items, items)).toEqual([]);
  });

  it('omits unchanged lines so the card shows only what moved', () => {
    const before = [li('BLANKET', 'ADULT', 40), li('JACKET', 'CHILD', 10)];
    const after = [li('BLANKET', 'ADULT', 40), li('JACKET', 'CHILD', 25)];
    const d = diffItems(before, after);
    expect(d).toHaveLength(1);
    expect(d[0]).toMatchObject({ category: 'JACKET', delta: 15 });
  });

  it('the §3.3 case: 15 blankets swapped for 15 jackets', () => {
    const d = diffItems(
      [li('BLANKET', 'ADULT', 40)],
      [li('BLANKET', 'ADULT', 25), li('JACKET', 'ADULT', 15)],
    );
    expect(d).toHaveLength(2);
    // The reduction is read first — it is the cargo the volunteer must hand back.
    expect(d[0]).toMatchObject({ category: 'BLANKET', before: 40, after: 25, delta: -15 });
    expect(d[1]).toMatchObject({ category: 'JACKET', before: 0, after: 15, delta: 15 });
  });

  it('treats a dropped line as after=0, not as absent', () => {
    const d = diffItems([li('BLANKET', 'INFANT', 12)], [li('JACKET', 'ADULT', 3)]);
    expect(d.find((l) => l.category === 'BLANKET')).toMatchObject({ before: 12, after: 0, delta: -12 });
  });

  it('is deterministic — same input, same order, every time', () => {
    const before = [li('WARM_WEAR', 'ADULT', 5), li('BLANKET', 'ADULT', 5)];
    const after = [li('SLEEPING_BAG', 'ADULT', 5), li('BLANKET', 'ADULT', 9)];
    expect(diffItems(before, after)).toEqual(diffItems(before, after));
  });
});

describe('describeDiff', () => {
  it('writes copy a volunteer can act on', () => {
    const d = diffItems(
      [li('BLANKET', 'ADULT', 40)],
      [li('BLANKET', 'ADULT', 25), li('JACKET', 'ADULT', 15)],
    );
    const s = describeDiff(d);
    expect(s).toContain('blanket (adult)');
    expect(s).toContain('40 → 25');
    expect(s).toContain('newly asked for');
  });

  it('never renders an empty card', () => {
    expect(describeDiff([])).toBe('No item changes.');
  });
});

describe('isMaterial', () => {
  it('a pure reduction the van can absorb is not material', () => {
    expect(isMaterial(diffItems([li('BLANKET', 'ADULT', 40)], [li('BLANKET', 'ADULT', 25)]))).toBe(false);
  });
  it('a dropped line is material — the volunteer is carrying it', () => {
    expect(isMaterial(diffItems([li('BLANKET', 'ADULT', 40)], [li('JACKET', 'ADULT', 40)]))).toBe(true);
  });
  it('a growing ask is material — the van may not hold it', () => {
    expect(isMaterial(diffItems([li('BLANKET', 'ADULT', 10)], [li('BLANKET', 'ADULT', 30)]))).toBe(true);
  });
});
