/**
 * packages/domain/keys.ts — single-table key builders (MASTER_PLAN §5).
 *
 * OWNER: Shikhar (the table itself is his prefix).
 *
 * Nobody hand-writes a key string anywhere else in the repo. Three people write
 * to this table; one typo'd prefix is an invisible orphan row.
 */

import type { Category, Size, Sku, BundleStatus, RequestStatus, RunStatus } from './types.js';

export const TABLE_ENV = 'BLANKET_RUN_TABLE';

export const sku = (category: Category, size: Size): Sku => `${category}#${size}`;

export const parseSku = (s: Sku): { category: Category; size: Size } => {
  const [category, size] = s.split('#') as [Category, Size];
  return { category, size };
};

// ─── PK / SK ────────────────────────────────────────────────────────────────

export const key = {
  hub: (hubId: string) => ({ PK: `HUB#${hubId}`, SK: 'META' }),

  hubStock: (hubId: string, category: Category, size: Size) => ({
    PK: `HUB#${hubId}`,
    SK: `STOCK#${sku(category, size)}`,
  }),

  bundle: (hubId: string, bundleId: string) => ({
    PK: `HUB#${hubId}`,
    SK: `BUNDLE#${bundleId}`,
  }),

  shelter: (shelterId: string) => ({ PK: `SHELTER#${shelterId}`, SK: 'META' }),

  request: (shelterId: string, requestId: string) => ({
    PK: `SHELTER#${shelterId}`,
    SK: `REQ#${requestId}`,
  }),

  volunteer: (volunteerId: string) => ({ PK: `VOL#${volunteerId}`, SK: 'META' }),

  /** Runs are keyed by status so "my active run" is a begins_with, not an index. */
  run: (volunteerId: string, status: RunStatus, runId: string) => ({
    PK: `VOL#${volunteerId}`,
    SK: `RUN#${status}#${runId}`,
  }),

  ledger: (hubId: string, at: string, eventId: string) => ({
    PK: `LEDGER#${hubId}`,
    SK: `${at}#${eventId}`,
  }),

  idempotency: (idempotencyKey: string) => ({
    PK: `IDEM#${idempotencyKey}`,
    SK: 'RESULT',
  }),

  /** [v2] holds */
  hold: (bundleId: string) => ({ PK: `HOLD#${bundleId}`, SK: 'HOLD' }),
};

// ─── GSI1 — the one and only index (§5) ─────────────────────────────────────
//
// GSI1PK = STATUS#<status>#<city>. GSI1SK is a generic string whose meaning
// depends on the entity. Only items that SET GSI1PK are projected, so one index
// serves bundles, requests and (in [v2]) the hold sweeper.

export const gsi1 = {
  bundle: (status: BundleStatus, city: string, category: Category, updatedAt: string) => ({
    GSI1PK: `STATUS#${status}#${city}`,
    GSI1SK: `${category}#${updatedAt}`,
  }),

  request: (status: RequestStatus, city: string, priority: string, neededBy: string) => ({
    GSI1PK: `STATUS#${status}#${city}`,
    GSI1SK: `${priority}#${neededBy}`,
  }),

  /**
   * Hub and Shelter META rows also ride GSI1, as ORG#HUB#<city> /
   * ORG#SHELTER#<city>. They are written once and read constantly, so this
   * keeps "list the hubs" a Query on a partition — §5: there is not one Scan
   * in the application.
   */
  org: (kind: 'HUB' | 'SHELTER', city: string, name: string) => ({
    GSI1PK: `ORG#${kind}#${city}`,
    GSI1SK: name,
  }),

  /** Board query partition. */
  statusPk: (status: string, city: string) => `STATUS#${status}#${city}`,
};

/**
 * A claimed bundle must LEAVE the board partition. We cannot delete a GSI key
 * attribute and set it in the same breath without care, so claimBundle rewrites
 * GSI1PK to the CLAIMED partition — the bundle stays queryable by status, and
 * disappears from STATUS#AVAILABLE#<city> within ~1s (§W5.4).
 */
export const BOARD_STATUS_AVAILABLE = 'AVAILABLE';
