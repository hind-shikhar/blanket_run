/**
 * amplify/functions/claim-bundle/transaction.ts — OWNER: Shikhar.
 *
 * THE answer to the hard part of the problem statement (MASTER_PLAN §3.1).
 *
 * Pure. No SDK calls, no clock, no randomness — everything is passed in, so the
 * whole contention core is unit-testable and race.ts can drive it locally.
 *
 * Mechanism: DynamoDB TransactWriteItems with a per-item ConditionExpression.
 * No lock table, no lease renewal, no stuck locks when a phone dies in a tunnel.
 *
 *   [0]        bundle   AVAILABLE + expected version  -> ALREADY_CLAIMED
 *   [1]        request  expected version + headroom   -> REQUEST_CHANGED
 *   [2 .. N+1] stock    allocated >= that line's qty  -> INSUFFICIENT_STOCK
 *   [N+2]      run      attribute_not_exists(PK)      -> RUN_ALREADY_EXISTS
 *   [N+3]      ledger   unconditional                 -> (cannot fail a condition)
 *
 * The index of the cancelled item IS the error code. That mapping is the
 * submission (§0, "what must NOT be cut").
 *
 * N is the number of DISTINCT SKUs in the bundle, not 1. An earlier version
 * moved stock for `items[0]` only, using the whole bundle's qty: a two-SKU
 * bundle then debited the first SKU for units that belonged to someone else's
 * bundle, left the second SKU stranded in `allocated` for ever, and made
 * confirmDelivery fail its `committed >= qty` check so the run could never be
 * completed. Verified against the deployed table before the fix, and again
 * after. One Update per line is what makes §5's invariant actually hold:
 *   available + allocated + committed + Σ(DELIVERED) == Σ(INTAKE), per SKU.
 */

import type { TransactWriteCommandInput } from '@aws-sdk/lib-dynamodb';
import type { ErrorCode, LineItem, RunStop } from '@blanket-run/domain';
import { key, gsi1, sku as makeSku } from '@blanket-run/domain';

export interface ClaimTxParams {
  /**
   * The run's stops, EMBEDDED in the run item. §5 is explicit that this is why
   * there is no runs index: "the client always arrives at a run from the
   * volunteer's own list, so it never needs a lookup by bare runId". An empty
   * array here would quietly cost that justification — the volunteer's run view
   * would have no pickup address and no drop address, and someone would add a
   * second index to get them back.
   */
  stops: RunStop[];
  bundleId: string;
  hubId: string;
  city: string;
  requestId: string;
  shelterId: string;
  volunteerId: string;
  volunteerName?: string;
  qty: number;
  expectedBundleVersion: number;
  expectedRequestVersion: number;
  /** The bundle's line items, snapshotted onto the run (reality vs plan, §2.4). */
  items: LineItem[];
  /**
   * requestedQty - qty, computed from a server-side read of the request.
   * DynamoDB ConditionExpression has NO arithmetic, so §3.1's
   * `committedQty + :qty <= requestedQty` cannot be written literally. We
   * pre-compute the bound instead. It is exactly as safe: requestedQty can only
   * change via amendRequest, which bumps `version`, and item [1] also conditions
   * on `version = :expectedRequestVersion`. A changed ask fails as
   * REQUEST_CHANGED before the headroom check can go stale.
   */
  maxCommittedQty: number;
  runId: string;
  eventId: string;
  now: string;
  tableName: string;
}

/**
 * The items of §3.1, in the order their indices are mapped below, for a bundle
 * of `stockLines` distinct SKUs. The shape is fixed; only the stock band grows.
 */
export function cancellationMapFor(stockLines: number): readonly ErrorCode[] {
  return [
    'ALREADY_CLAIMED',
    'REQUEST_CHANGED',
    ...(Array(Math.max(1, stockLines)).fill('INSUFFICIENT_STOCK') as ErrorCode[]),
    'RUN_ALREADY_EXISTS',
    // The last item is the unconditional ledger Put; it can only fail on throughput.
    'STALE_VERSION',
  ];
}

/** The single-SKU case, which is every bundle in the fixtures and the demo. */
export const CANCELLATION_MAP: readonly ErrorCode[] = cancellationMapFor(1);

/**
 * Merge line items by SKU. Two Updates on one item inside one
 * TransactWriteItems is rejected outright by DynamoDB
 * ("Transaction request cannot include multiple operations on one item"),
 * which would turn a data-entry quirk into a claim that can never succeed.
 * `parseLineItems` already does this on the way in; a bundle can also arrive
 * from a fixture or a teammate's Lambda, so the claim does not assume it.
 */
export function mergeBySku(items: readonly LineItem[]): LineItem[] {
  const merged = new Map<string, LineItem>();
  for (const li of items) {
    const k = `${li.category}#${li.size}`;
    const prev = merged.get(k);
    merged.set(k, prev ? { ...li, qty: prev.qty + li.qty } : { ...li });
  }
  return [...merged.values()];
}

export function buildClaimTransaction(p: ClaimTxParams): TransactWriteCommandInput {
  const lines = mergeBySku(p.items);
  const primary = lines[0];

  if (!primary) {
    throw new Error('claimBundle: bundle has no line items');
  }
  const stockSku = makeSku(primary.category, primary.size);

  // One Update per SKU. Each carries its OWN quantity and its OWN condition,
  // so a bundle of 20 blankets + 10 jackets debits 20 from blankets and 10
  // from jackets — and if either line has moved under us, that line's index is
  // what DynamoDB cancels on, which is what the error mapping reads.
  const stockUpdates = lines.map((li) => ({
    Update: {
      TableName: p.tableName,
      Key: key.hubStock(p.hubId, li.category, li.size),
      // §2.1 — a delta, never an assignment.
      UpdateExpression: 'ADD #allocated :negQty, #committed :qty, #version :one',
      ConditionExpression: '#allocated >= :qty',
      ExpressionAttributeNames: {
        '#allocated': 'allocated',
        '#committed': 'committed',
        '#version': 'version',
      },
      ExpressionAttributeValues: {
        ':negQty': -li.qty,
        ':qty': li.qty,
        ':one': 1,
      },
    },
  }));

  return {
    TransactItems: [
      // ── [0] The bundle. First writer wins. ──────────────────────────────
      {
        Update: {
          TableName: p.tableName,
          Key: key.bundle(p.hubId, p.bundleId),
          UpdateExpression:
            'SET #status = :claimed, #claimedBy = :vol, #claimedByName = :volName, ' +
            '#claimedAt = :now, #updatedAt = :now, #gpk = :claimedPk ADD #version :one',
          // §3.1 note: with holds ([v2]) this also allows 'HELD' when heldBy = :vol.
          ConditionExpression: '#status = :available AND #version = :expBundleVer',
          ExpressionAttributeNames: {
            '#status': 'status',
            '#claimedBy': 'claimedBy',
            '#claimedByName': 'claimedByName',
            '#claimedAt': 'claimedAt',
            '#updatedAt': 'updatedAt',
            '#version': 'version',
            '#gpk': 'GSI1PK',
          },
          ExpressionAttributeValues: {
            ':claimed': 'CLAIMED',
            ':available': 'AVAILABLE',
            ':vol': p.volunteerId,
            ':volName': p.volunteerName ?? p.volunteerId,
            ':now': p.now,
            ':one': 1,
            ':expBundleVer': p.expectedBundleVersion,
            // Moving the GSI1 partition is what makes the bundle vanish from
            // every other volunteer's board within ~1s (W5.4).
            ':claimedPk': gsi1.statusPk('CLAIMED', p.city),
          },
        },
      },

      // ── [1] The shelter's request. Did the ask change while they decided? ─
      {
        Update: {
          TableName: p.tableName,
          Key: key.request(p.shelterId, p.requestId),
          UpdateExpression: 'SET #updatedAt = :now ADD #committedQty :qty',
          ConditionExpression:
            '#version = :expReqVer AND #committedQty <= :maxCommitted AND #status = :open',
          ExpressionAttributeNames: {
            '#version': 'version',
            '#committedQty': 'committedQty',
            '#status': 'status',
            '#updatedAt': 'updatedAt',
          },
          ExpressionAttributeValues: {
            ':expReqVer': p.expectedRequestVersion,
            ':qty': p.qty,
            ':maxCommitted': p.maxCommittedQty,
            ':open': 'OPEN',
            ':now': p.now,
          },
        },
      },

      // ── [2 .. N+1] Stock, one item per SKU. §5: allocated -> committed.
      //        Never SET, only ADD delta.
      ...stockUpdates,

      // ── [N+2] The run. runId is derived from the idempotency key, so a retry
      //        that slips past the gate collides here instead of creating a
      //        second run. Benign, and named as such.
      //
      //        It is born CLAIMED, not IN_PROGRESS. The tap is the claim (§2.3);
      //        setting off is a separate fact that only the volunteer can report,
      //        and startRun (W7) is what reports it. `startedAt` is therefore
      //        deliberately absent here -- stamping it now would mean every van
      //        looks as though it left the moment someone tapped a button.
      {
        Put: {
          TableName: p.tableName,
          Item: {
            ...key.run(p.volunteerId, 'CLAIMED', p.runId),
            runId: p.runId,
            volunteerId: p.volunteerId,
            status: 'CLAIMED',
            hubId: p.hubId,
            shelterId: p.shelterId,
            bundleId: p.bundleId,
            requestId: p.requestId,
            stops: p.stops,
            snapshotItems: lines,
            requestVersionSeen: p.expectedRequestVersion,
            claimedAt: p.now,
          },
          ConditionExpression: 'attribute_not_exists(PK)',
        },
      },

      // ── [N+3] The ledger. Append-only, unconditional. §2.2: stock numbers are
      //        a derived cache; this is the truth.
      {
        Put: {
          TableName: p.tableName,
          Item: {
            ...key.ledger(p.hubId, p.now, p.eventId),
            eventId: p.eventId,
            type: 'BUNDLE_CLAIMED',
            hubId: p.hubId,
            sku: stockSku,
            delta: -p.qty,
            lines: lines.map((li) => ({ sku: makeSku(li.category, li.size), qty: li.qty })),
            actor: p.volunteerId,
            runId: p.runId,
            bundleId: p.bundleId,
            requestId: p.requestId,
            at: p.now,
            reason: 'claimBundle',
          },
        },
      },
    ],
  };
}

/**
 * §3.1 Step 2. The loser never sees "something went wrong". The loser sees
 * WHY, WHO won, and WHAT TO DO INSTEAD — because we read
 * CancellationReasons[] by index and map it to a typed error.
 */
export function mapCancellation(
  reasons: Array<{ Code?: string; Message?: string } | null | undefined> | undefined,
  /**
   * How many stock items the transaction carried — one per distinct SKU in the
   * bundle. Without it the indices past the stock band shift and a bundle of
   * two SKUs would report the run collision as INSUFFICIENT_STOCK. Defaults to
   * the single-SKU shape so existing callers keep their meaning.
   */
  stockLines = 1,
): { index: number; code: ErrorCode } {
  const map = cancellationMapFor(stockLines);
  if (!reasons) return { index: -1, code: 'STALE_VERSION' };

  // The FIRST item that is not clean, not the first ConditionalCheckFailed.
  // Verified against real DynamoDB: a cancellation can be mixed, e.g.
  // [TransactionConflict, ConditionalCheckFailed, None, None, None] — the
  // bundle collided with the winner mid-commit while the request's version
  // condition failed outright because the winner had bumped it. Looking only
  // for ConditionalCheckFailed would skip item [0] and report REQUEST_CHANGED,
  // telling the volunteer the shelter edited its order when in truth they lost
  // the race. Items are ordered by authority: [0], the bundle, is the arbiter.
  const index = reasons.findIndex((r) => r?.Code && r.Code !== 'None');
  if (index < 0) {
    // Not a condition failure — throughput, item size, or a validation fault.
    const throttled = reasons.some(
      (r) => r?.Code === 'ThrottlingError' || r?.Code === 'ProvisionedThroughputExceeded',
    );
    // Both land on STALE_VERSION: the frozen error set has no better code, and
    // the caller has already filtered throttles (isThrottle) and conflicts
    // (isConflict) before reaching here. `throttled` is kept for the log line.
    void throttled;
    return { index: -1, code: 'STALE_VERSION' };
  }

  return { index, code: map[index] ?? 'STALE_VERSION' };
}

/**
 * True when DynamoDB cancelled because another transaction was mid-flight on
 * one of our items. It cancels BEFORE evaluating our conditions, so there is no
 * ConditionalCheckFailed to map by index — the claim is neither won nor lost
 * yet, and the only honest response is to retry. Documented as retryable.
 */
export function isConflict(
  reasons: Array<{ Code?: string } | null | undefined> | undefined,
): boolean {
  if (!reasons) return false;
  return (
    reasons.some((r) => r?.Code === 'TransactionConflict') &&
    !reasons.some((r) => r?.Code === 'ConditionalCheckFailed')
  );
}

/** True when the transaction failed purely on capacity, not on an invariant. */
export function isThrottle(
  reasons: Array<{ Code?: string } | null | undefined> | undefined,
): boolean {
  if (!reasons) return false;
  return (
    reasons.some(
      (r) => r?.Code === 'ThrottlingError' || r?.Code === 'ProvisionedThroughputExceeded',
    ) && !reasons.some((r) => r?.Code === 'ConditionalCheckFailed')
  );
}
