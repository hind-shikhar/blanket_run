/**
 * The board must never offer a "Take N" the server is going to refuse. These
 * are the four refusals splitBundle can issue, checked on the client side so
 * the button simply is not drawn.
 */
import { describe, it, expect } from 'vitest';
import { splitTakeFor } from '../split-plan.js';
import type { LineItem } from '../../../../../../packages/domain/src/index.js';

const bundle = (items: LineItem[]) => ({ items, totalQty: items.reduce((n, i) => n + i.qty, 0) });
const need = (items: LineItem[]) => ({ items });

const B25: LineItem = { category: 'BLANKET', size: 'ADULT', qty: 25 };
const J10: LineItem = { category: 'JACKET', size: 'CHILD', qty: 10 };

describe('splitTakeFor', () => {
  it('takes exactly the shelter\u2019s headroom when one line covers it', () => {
    const take = splitTakeFor(bundle([B25]), need([B25]), 10);
    expect(take).toEqual([{ category: 'BLANKET', size: 'ADULT', qty: 10 }]);
  });

  it('never offers more than the headroom', () => {
    const take = splitTakeFor(bundle([B25, J10]), need([B25, J10]), 12);
    expect(take?.reduce((n, l) => n + l.qty, 0)).toBe(12);
  });

  it('ignores lines the shelter did not ask for', () => {
    const take = splitTakeFor(bundle([B25, J10]), need([J10]), 4);
    expect(take).toEqual([{ category: 'JACKET', size: 'CHILD', qty: 4 }]);
  });

  it('returns null when nothing in the bundle matches the need', () => {
    expect(splitTakeFor(bundle([B25]), need([J10]), 5)).toBeNull();
  });

  it('returns null when the headroom is zero or negative', () => {
    expect(splitTakeFor(bundle([B25]), need([B25]), 0)).toBeNull();
    expect(splitTakeFor(bundle([B25]), need([B25]), -3)).toBeNull();
  });

  it('returns null rather than propose emptying the bundle', () => {
    // Headroom covers the whole bundle, so this should be an ordinary claim.
    expect(splitTakeFor(bundle([B25]), need([B25]), 25)).toBeNull();
    expect(splitTakeFor(bundle([B25]), need([B25]), 40)).toBeNull();
  });

  it('spills across lines in the bundle\u2019s own order', () => {
    const take = splitTakeFor(bundle([J10, B25]), need([J10, B25]), 14);
    expect(take).toEqual([
      { category: 'JACKET', size: 'CHILD', qty: 10 },
      { category: 'BLANKET', size: 'ADULT', qty: 4 },
    ]);
  });
});
