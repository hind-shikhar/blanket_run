/**
 * amplify/functions/donation-intake/handler.ts
 *
 * OWNER: Kinjal — W1 donation intake.
 *
 * ── STUB ──────────────────────────────────────────────────────────────────
 * Scaffolded by Shikhar on 18 Dec so that amplify/data/resource.ts could be
 * deployed and FROZEN (§12) without blocking on anyone's feature work. The
 * contract — arguments, return shape, error codes — is already fixed; only the
 * body below is yours to write.
 *
 * ADD available :qty on the STOCK# row + an INTAKE ledger event. Intake only ever increases stock, so there is no contention here — no condition needed beyond the row existing.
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

export const handler: Schema['createDonationIntake']['functionHandler'] = async () => {
  return {
    ok: false,
    data: null,
    error: {
      code: 'NOT_IMPLEMENTED',
      message: 'createDonationIntake is not implemented yet — owner: Kinjal (W1 donation intake).',
      context: null,
    },
  };
};
