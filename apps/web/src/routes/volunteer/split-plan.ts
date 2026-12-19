/**
 * apps/web/src/routes/volunteer/split-plan.ts — OWNER: Aaryaa, W2b.
 *
 * Deciding WHICH part of a bundle to carve off is a rule, not a rendering
 * concern, so it lives here rather than inside VolunteerBoard.tsx: a .ts
 * module with no React in it can be unit-tested directly, the same way
 * claim-bundle keeps its transaction pure.
 */

import type { LineItem } from '@blanket-run/domain';

/**
 * The part of a bundle this shelter can actually take (W2b).
 *
 * Walks the bundle's own lines in order, keeping only SKUs the request asked
 * for, and stops once the shelter's headroom is full. Returns null when there
 * is nothing sensible to carve off — no matching line, nothing would be left
 * behind, or the whole bundle already fits and should simply be claimed.
 *
 * Deliberately conservative: it never offers to take more than the shelter has
 * room for, so the claim that follows cannot fail its headroom condition.
 */
export function splitTakeFor(
  bundle: { items: LineItem[]; totalQty: number },
  need: { items: LineItem[] },
  headroom: number,
): LineItem[] | null {
  if (headroom <= 0) return null;
  const wanted = (li: LineItem) =>
    need.items.some((ni) => ni.category === li.category && ni.size === li.size);

  let left = headroom;
  const take: LineItem[] = [];
  for (const li of bundle.items) {
    if (left <= 0) break;
    if (!wanted(li)) continue;
    const qty = Math.min(li.qty, left);
    if (qty > 0) {
      take.push({ category: li.category, size: li.size, qty });
      left -= qty;
    }
  }

  const takenQty = take.reduce((n, li) => n + li.qty, 0);
  // Nothing to take, or taking it would empty the bundle — the server refuses
  // both, so do not offer a button that is going to be rejected.
  if (takenQty <= 0 || takenQty >= bundle.totalQty) return null;
  return take;
}
