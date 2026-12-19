/**
 * packages/domain/amendment.ts — OWNER: Parth (§9, W8).
 *
 * The item-level diff behind the second graded requirement: a shelter's needs
 * change while a volunteer is already driving. §3.3 says the volunteer must see
 * WHAT changed, not "this request was updated" — so the diff is computed once,
 * server-side, stored on the item, and pushed down the onRequestAmended
 * subscription. The Amendment Card renders exactly this array.
 *
 * Pure. No AWS, no clock, no I/O — so it is unit-tested directly (§9: "the diff
 * logic is a pure function testable with zero AWS").
 */

import type { LineItem, AmendmentDiffLine, Category, Size } from './types.js';

const skuOf = (li: { category: Category; size: Size }) => `${li.category}#${li.size}`;

/**
 * Every SKU that appears in either list, with before/after/delta.
 * Unchanged lines are omitted: a card that lists what stayed the same buries
 * the one line that did not.
 *
 * Ordering is deterministic — removals and reductions first, then additions,
 * then alphabetically — because the volunteer reads the top line and decides.
 * "−15 blankets" matters more than "+15 jackets": one is cargo they must give
 * back, the other is cargo they may not have.
 */
export function diffItems(before: LineItem[], after: LineItem[]): AmendmentDiffLine[] {
  const b = new Map<string, LineItem>(before.map((li) => [skuOf(li), li]));
  const a = new Map<string, LineItem>(after.map((li) => [skuOf(li), li]));

  const lines: AmendmentDiffLine[] = [];
  for (const sku of new Set([...b.keys(), ...a.keys()])) {
    const prev = b.get(sku);
    const next = a.get(sku);
    const beforeQty = prev?.qty ?? 0;
    const afterQty = next?.qty ?? 0;
    if (beforeQty === afterQty) continue;
    const ref = (next ?? prev) as LineItem;
    lines.push({
      category: ref.category,
      size: ref.size,
      before: beforeQty,
      after: afterQty,
      delta: afterQty - beforeQty,
    });
  }

  return lines.sort(
    (x, y) =>
      Math.sign(x.delta) - Math.sign(y.delta) ||
      skuOf(x).localeCompare(skuOf(y)),
  );
}

/**
 * One line of human copy per change, for the Amendment Card and for the
 * ledger's `reason`. Kept here rather than in the UI so the card, the
 * notification and the audit trail can never disagree about what happened.
 */
export function describeDiff(lines: AmendmentDiffLine[]): string {
  if (lines.length === 0) return 'No item changes.';
  return lines
    .map((l) => {
      const noun = `${l.category.toLowerCase().replace('_', ' ')} (${l.size.toLowerCase()})`;
      if (l.before === 0) return `+${l.after} ${noun}, newly asked for`;
      if (l.after === 0) return `−${l.before} ${noun}, no longer needed`;
      return `${l.delta > 0 ? '+' : '−'}${Math.abs(l.delta)} ${noun} (${l.before} → ${l.after})`;
    })
    .join(', ');
}

/**
 * A diff is *material* to a volunteer already carrying cargo only if something
 * they are holding is no longer wanted, or the ask grew. A pure reduction they
 * can satisfy from the van is not worth interrupting a drive for — §3.3 is
 * about the two cases that matter, not about every edit.
 */
export const isMaterial = (lines: AmendmentDiffLine[]): boolean =>
  lines.some((l) => l.after === 0 || l.delta > 0);
