/**
 * amplify/functions/split-bundle/transaction.ts — OWNER: Kinjal, W2b.
 *
 * Carve a smaller bundle out of an AVAILABLE one, so a shelter that needs 10
 * is not told to take 25 or nothing.
 *
 * Pure, for the same reason claim-bundle/transaction.ts is pure: no SDK, no
 * clock, no randomness. Everything is passed in, so the rules are unit-testable
 * without AWS.
 *
 * ── Why this moves no stock ──────────────────────────────────────────────────
 *
 * §5's transition table has createBundle move available -> allocated. Both
 * halves of a split are still allocated, still at the same hub, still unclaimed.
 * Nothing crosses a counter boundary, so the invariant
 *
 *     available + allocated + committed + Σ(DELIVERED) == Σ(INTAKE)
 *
 * holds by construction rather than by arithmetic. That is the whole reason
 * splitting is safe to add late: it redistributes goods between two BUNDLE#
 * items and touches no STOCK# row at all. A split that moved stock would need
 * the same per-SKU conditional band the claim has, and would be able to fail
 * halfway. This cannot.
 *
 * ── The transaction ──────────────────────────────────────────────────────────
 *
 *   [0] original bundle  AVAILABLE + expected version  -> ALREADY_CLAIMED
 *   [1] new bundle       attribute_not_exists(PK)      -> RUN_ALREADY_EXISTS
 *   [2] ledger           unconditional                 -> (capacity only)
 *
 * Item [0] is the arbiter, exactly as in the claim: if another volunteer
 * claimed the bundle, or another manager split it first, the version has moved
 * and this whole transaction is cancelled. Nobody ever observes half a split.
 */

import type { TransactWriteCommandInput } from '@aws-sdk/lib-dynamodb';
import type { ErrorCode, LineItem } from '@blanket-run/domain';
import { key, gsi1, sku as makeSku } from '@blanket-run/domain';

/** Items of the transaction, in order, mapped to the frozen error codes (§6). */
export const SPLIT_CANCELLATION_MAP: readonly ErrorCode[] = [
  'ALREADY_CLAIMED',
  'RUN_ALREADY_EXISTS',
  'STALE_VERSION',
];

export interface SplitPlan {
  /** What the new, smaller bundle gets. */
  taken: LineItem[];
  /** What stays on the original. Never empty — see splitLines. */
  remainder: LineItem[];
  takenQty: number;
  remainderQty: number;
}

const keyOf = (li: LineItem) => `${li.category}#${li.size}`;

/**
 * Work out the two halves, or say in words why the ask is not a split.
 *
 * Rules, each of which exists because the alternative corrupts something:
 *
 *  - every requested SKU must be in the bundle          (else we would invent goods)
 *  - no line may exceed what the bundle holds           (else allocated goes negative)
 *  - at least one unit must be taken                    (else it is a no-op that still
 *                                                        bumps the version and knocks
 *                                                        every open board offline)
 *  - at least one unit must remain                      (a "split" that takes everything
 *                                                        is a rename; it would leave an
 *                                                        empty BUNDLE# row on the board
 *                                                        that nobody can ever claim,
 *                                                        because buildClaimTransaction
 *                                                        throws on a bundle with no lines)
 */
export function splitLines(
  original: readonly LineItem[],
  take: readonly LineItem[],
): SplitPlan | string {
  const have = new Map<string, LineItem>();
  for (const li of original) {
    const k = keyOf(li);
    const prev = have.get(k);
    have.set(k, prev ? { ...li, qty: prev.qty + li.qty } : { ...li });
  }

  const want = new Map<string, LineItem>();
  for (const li of take) {
    const k = keyOf(li);
    const prev = want.get(k);
    want.set(k, prev ? { ...li, qty: prev.qty + li.qty } : { ...li });
  }

  const taken: LineItem[] = [];
  const remainder: LineItem[] = [];

  for (const [k, w] of want) {
    const h = have.get(k);
    if (!h) {
      return `This bundle holds no ${w.category.toLowerCase().replace('_', ' ')} (${w.size.toLowerCase()}), so none can be split off.`;
    }
    if (w.qty > h.qty) {
      return `The bundle has ${h.qty} × ${w.category}/${w.size}; the split asks for ${w.qty}.`;
    }
  }

  // Walk the ORIGINAL, not the request, so line order is preserved on both
  // halves. The board sorts by the first line's category (GSI1SK), and a
  // reordered remainder would jump position on every open board for no reason.
  for (const [k, h] of have) {
    const w = want.get(k);
    const takeQty = w ? w.qty : 0;
    const leftQty = h.qty - takeQty;
    if (takeQty > 0) taken.push({ category: h.category, size: h.size, qty: takeQty });
    if (leftQty > 0) remainder.push({ category: h.category, size: h.size, qty: leftQty });
  }

  const takenQty = taken.reduce((s, li) => s + li.qty, 0);
  const remainderQty = remainder.reduce((s, li) => s + li.qty, 0);

  if (takenQty <= 0) return 'A split must take at least one unit.';
  if (remainderQty <= 0) {
    return 'A split must leave something behind. To move the whole bundle, claim it as it is.';
  }

  return { taken, remainder, takenQty, remainderQty };
}

export interface SplitTxParams {
  hubId: string;
  city: string;
  /** The bundle being cut down. */
  bundleId: string;
  expectedVersion: number;
  /** The code minted for the carved-off half. */
  newBundleId: string;
  plan: SplitPlan;
  actor?: string;
  eventId: string;
  now: string;
  tableName: string;
  /** Carried onto the new bundle so its age is the original's, not now. */
  originalCreatedAt: string;
}

export function buildSplitTransaction(p: SplitTxParams): TransactWriteCommandInput {
  const { plan } = p;
  const remainderPrimary = plan.remainder[0];
  const takenPrimary = plan.taken[0];

  if (!remainderPrimary || !takenPrimary) {
    // splitLines guarantees both are non-empty; this is a belt-and-braces guard
    // so a future caller that skips validation fails loudly instead of writing
    // an unclaimable bundle.
    throw new Error('splitBundle: both halves must have line items');
  }

  return {
    TransactItems: [
      // ── [0] The original, cut down. The arbiter. ────────────────────────
      //
      // GSI1SK is rewritten, not left alone: it is `<primary category>#<updatedAt>`,
      // and splitting the whole of the first line away changes which category
      // is primary. Leaving the old value would sort the bundle on the board
      // under a category it no longer contains.
      {
        Update: {
          TableName: p.tableName,
          Key: key.bundle(p.hubId, p.bundleId),
          UpdateExpression:
            'SET #items = :items, #totalQty = :totalQty, #updatedAt = :now, #gsk = :gsk ' +
            'ADD #version :one',
          ConditionExpression: '#status = :available AND #version = :expVer',
          ExpressionAttributeNames: {
            '#items': 'items',
            '#totalQty': 'totalQty',
            '#updatedAt': 'updatedAt',
            '#status': 'status',
            '#version': 'version',
            '#gsk': 'GSI1SK',
          },
          ExpressionAttributeValues: {
            ':items': plan.remainder,
            ':totalQty': plan.remainderQty,
            ':now': p.now,
            ':available': 'AVAILABLE',
            ':expVer': p.expectedVersion,
            ':one': 1,
            ':gsk': `${remainderPrimary.category}#${p.now}`,
          },
        },
      },

      // ── [1] The carved-off half, born AVAILABLE on the same board. ──────
      {
        Put: {
          TableName: p.tableName,
          Item: {
            ...key.bundle(p.hubId, p.newBundleId),
            ...gsi1.bundle('AVAILABLE', p.city, takenPrimary.category, p.now),
            bundleId: p.newBundleId,
            hubId: p.hubId,
            city: p.city,
            items: plan.taken,
            totalQty: plan.takenQty,
            status: 'AVAILABLE',
            // A fresh bundle, so a fresh version line: a claim racing this
            // split reads version 0 from the board it just received.
            version: 0,
            createdAt: p.originalCreatedAt,
            updatedAt: p.now,
            splitFrom: p.bundleId,
            ...(p.actor ? { createdBy: p.actor } : {}),
          },
          ConditionExpression: 'attribute_not_exists(PK)',
        },
      },

      // ── [2] The ledger. delta 0 — nothing entered or left the hub. ──────
      {
        Put: {
          TableName: p.tableName,
          Item: {
            ...key.ledger(p.hubId, p.now, p.eventId),
            eventId: p.eventId,
            type: 'BUNDLE_SPLIT',
            hubId: p.hubId,
            sku: makeSku(takenPrimary.category, takenPrimary.size),
            delta: 0,
            at: p.now,
            bundleId: p.bundleId,
            lines: plan.taken.map((li) => ({ sku: makeSku(li.category, li.size), qty: li.qty })),
            ...(p.actor ? { actor: p.actor } : {}),
            reason:
              `split ${plan.takenQty} unit(s) into ${p.newBundleId}; ` +
              `${plan.remainderQty} left on ${p.bundleId}`,
          },
        },
      },
    ],
  };
}

/** Same index-is-the-error-code reading as the claim (§3.1 step 2). */
export function mapSplitCancellation(
  reasons: Array<{ Code?: string } | null | undefined> | undefined,
): { index: number; code: ErrorCode } {
  if (!reasons) return { index: -1, code: 'STALE_VERSION' };
  const index = reasons.findIndex((r) => r?.Code && r.Code !== 'None');
  if (index < 0) return { index: -1, code: 'STALE_VERSION' };
  return { index, code: SPLIT_CANCELLATION_MAP[index] ?? 'STALE_VERSION' };
}
