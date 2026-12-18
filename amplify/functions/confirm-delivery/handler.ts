/**
 * amplify/functions/confirm-delivery/handler.ts
 *
 * OWNER: Parth — W7 proof of delivery.
 *
 * ── STUB ──────────────────────────────────────────────────────────────────
 * Scaffolded by Shikhar on 18 Dec so that amplify/data/resource.ts could be
 * deployed and FROZEN (§12) without blocking on anyone's feature work. The
 * contract — arguments, return shape, error codes — is already fixed; only the
 * body below is yours to write.
 *
 * ADD committed -qty on stock, ADD deliveredQty +qty on the request, close the request if fully met, DELIVERED ledger event. If delivered != planned, record VARIANCE with a reason. If requestVersionSeen is stale, STILL record the actual handed-over quantities and flag DELIVERED_AGAINST_STALE_PLAN (§3.3.5) — reality wins over plan.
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

export const handler: Schema['confirmDelivery']['functionHandler'] = async () => {
  return {
    ok: false,
    data: null,
    error: {
      code: 'NOT_IMPLEMENTED',
      message: 'confirmDelivery is not implemented yet — owner: Parth (W7 proof of delivery).',
      context: null,
    },
  };
};
