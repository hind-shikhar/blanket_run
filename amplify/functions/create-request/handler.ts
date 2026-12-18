/**
 * amplify/functions/create-request/handler.ts
 *
 * OWNER: Parth — W3 shelter posts a need.
 *
 * ── STUB ──────────────────────────────────────────────────────────────────
 * Scaffolded by Shikhar on 18 Dec so that amplify/data/resource.ts could be
 * deployed and FROZEN (§12) without blocking on anyone's feature work. The
 * contract — arguments, return shape, error codes — is already fixed; only the
 * body below is yours to write.
 *
 * Write REQ# with version=0 status=OPEN, GSI1PK=STATUS#OPEN#<city>, GSI1SK=<priority>#<neededBy>. committedQty and deliveredQty start at 0 — claimBundle conditions on both, so they must exist as numbers from the first write.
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

export const handler: Schema['createRequest']['functionHandler'] = async () => {
  return {
    ok: false,
    data: null,
    error: {
      code: 'NOT_IMPLEMENTED',
      message: 'createRequest is not implemented yet — owner: Parth (W3 shelter posts a need).',
      context: null,
    },
  };
};
