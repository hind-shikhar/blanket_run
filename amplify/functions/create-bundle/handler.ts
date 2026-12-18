/**
 * amplify/functions/create-bundle/handler.ts
 *
 * OWNER: Kinjal — W2 bundle building.
 *
 * ── STUB ──────────────────────────────────────────────────────────────────
 * Scaffolded by Shikhar on 18 Dec so that amplify/data/resource.ts could be
 * deployed and FROZEN (§12) without blocking on anyone's feature work. The
 * contract — arguments, return shape, error codes — is already fixed; only the
 * body below is yours to write.
 *
 * Transaction: ADD available -qty, allocated +qty on each STOCK# row (condition available >= qty), create BUNDLE# with status=AVAILABLE version=0 and GSI1PK=STATUS#AVAILABLE#<city>, plus a BUNDLE_CREATED ledger event. Failure: INSUFFICIENT_STOCK with the real available figure so the UI can offer to cap the bundle.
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

export const handler: Schema['createBundle']['functionHandler'] = async () => {
  return {
    ok: false,
    data: null,
    error: {
      code: 'NOT_IMPLEMENTED',
      message: 'createBundle is not implemented yet — owner: Kinjal (W2 bundle building).',
      context: null,
    },
  };
};
