/**
 * amplify/functions/amend-request/handler.ts
 *
 * OWNER: Parth — W8 mid-route amendment — the SECOND graded requirement.
 *
 * ── STUB ──────────────────────────────────────────────────────────────────
 * Scaffolded by Shikhar on 18 Dec so that amplify/data/resource.ts could be
 * deployed and FROZEN (§12) without blocking on anyone's feature work. The
 * contract — arguments, return shape, error codes — is already fixed; only the
 * body below is yours to write.
 *
 * Bump version (ADD version :one, condition version = :expectedVersion), recompute requestedQty, write a REQUEST_AMENDED ledger event carrying the item-level diff. v1 computes the diff HERE and the Amendment Card shows it directly; the reconcileRun four-quadrant classifier is [v2]. The version bump is what makes an in-flight claimBundle fail as REQUEST_CHANGED.
 *
 * Rules this body must obey (§2):
 *   1. Never `SET stock = x`. Only `ADD stock ±delta` with a ConditionExpression.
 *   2. Every state change writes a LEDGER# event in the SAME transaction.
 *   4. Reality wins over plan.
 *   §9. Touch ONE key prefix. Only claim-bundle may cross prefixes.
 *
 * Use packages/domain's `key` / `gsi1` builders. Never hand-write a key string.
 */

import type { Schema } from '../../data/resource.js';

export const handler: Schema['amendRequest']['functionHandler'] = async () => {
  return {
    ok: false,
    data: null,
    error: {
      code: 'NOT_IMPLEMENTED',
      message: 'amendRequest is not implemented yet — owner: Parth (W8 mid-route amendment — the SECOND graded requirement).',
      context: null,
    },
  };
};
