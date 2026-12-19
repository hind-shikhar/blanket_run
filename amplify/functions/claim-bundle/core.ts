/**
 * amplify/functions/claim-bundle/core.ts — OWNER: Shikhar. W5.
 *
 * The contention core, with its DynamoDB client INJECTED. That one choice is
 * what lets scripts/race.ts drive the exact same code path — the same
 * ConditionExpression strings, the same cancellation-index mapping — against a
 * local store before the sandbox exists, and against real DynamoDB after.
 *
 * This is the ONE function allowed to write across key prefixes (§9). It
 * touches HUB#/BUNDLE#, HUB#/STOCK#, SHELTER#/REQ#, VOL#/RUN# and LEDGER# in a
 * single transaction, because that atomicity IS the answer to the hard part.
 */

import {
  GetCommand,
  QueryCommand,
  BatchGetCommand,
  TransactWriteCommand,
  type DynamoDBDocumentClient,
} from '@aws-sdk/lib-dynamodb';
import { createHash, randomUUID } from 'node:crypto';
import type { Json } from '../shared/lambda-util.js';
import {
  key,
  gsi1,
  haversineKm,
  formatKm,
  sku as makeSku,
  ERROR_MESSAGES,
  type Bundle,
  type ShelterRequest,
  type Shelter,
  type Hub,
  type RunStop,
  type BundleAlternative,
  type ClaimBundleInput,
  type ClaimBundleOutput,
  type Result,
  type ErrorCode,
  type ErrorContext,
} from '@blanket-run/domain';
import { buildClaimTransaction, mapCancellation, mergeBySku, isThrottle, isConflict } from './transaction.js';
import { withIdempotency } from './idempotency.js';

/** What AppSync sees. `context` and `alternatives` travel as AWSJSON strings. */
export interface ClaimBundleResponse {
  ok: boolean;
  data: ClaimBundleOutput | null;
  error: { code: string; message: string; context: Json } | null;
  /** AWSJSON. The array itself — AppSync encodes it once on the way out. */
  alternatives: Json;
}

/**
 * Derived, not random. A retry that slips past the idempotency gate then
 * collides on transaction item [3] instead of quietly creating a second run.
 */
/**
 * A TransactionConflict is transient by definition — it means a competing claim
 * was committing at that instant. Four attempts over ~0.3s covers a realistic
 * burst without holding the Lambda open long enough to matter.
 */
const CONFLICT_ATTEMPTS = 4;
const CONFLICT_BACKOFF_MS = 25;

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

export const runIdFor = (idempotencyKey: string) =>
  'R-' + createHash('sha256').update(idempotencyKey).digest('hex').slice(0, 12).toUpperCase();

export interface ClaimCoreDeps {
  ddb: DynamoDBDocumentClient;
  table: string;
  /** Injectable for deterministic tests. */
  now?: () => Date;
  newEventId?: () => string;
}

export function makeClaimCore({ ddb, table, now = () => new Date(), newEventId = randomUUID }: ClaimCoreDeps) {
  async function claimBundle(a: ClaimBundleInput): Promise<ClaimBundleResponse> {
    const { result, replayed } = await withIdempotency<ClaimBundleOutput>(
      ddb,
      table,
      a.idempotencyKey,
      () => runClaim(a),
    );

    if (result.ok) {
      return {
        ok: true,
        data: { ...result.data, replayed: replayed || result.data.replayed },
        error: null,
        alternatives: null,
      };
    }

    // §2.7: losing a race is a first-class UX state, not an error toast.
    const alternatives =
      result.error.code === 'ALREADY_CLAIMED' || result.error.code === 'INSUFFICIENT_STOCK'
        ? await findAlternatives(a.shelterId, a.bundleId).catch(() => [])
        : [];

    return {
      ok: false,
      data: null,
      error: {
        code: result.error.code,
        message: result.error.message,
        context: result.error.context ?? {},
      },
      alternatives,
    };
  }

  async function runClaim(a: ClaimBundleInput): Promise<Result<ClaimBundleOutput>> {
    // Server-side read. Never trust the client for an invariant bound.
    // Hub and shelter come along for the ride because the run's stops are
    // EMBEDDED in the run item (§5) and need real addresses. Four Gets, one
    // round trip, no second index.
    const [bundleRes, requestRes, hubRes, shelterRes] = await Promise.all([
      ddb.send(new GetCommand({ TableName: table, Key: key.bundle(a.hubId, a.bundleId) })),
      ddb.send(new GetCommand({ TableName: table, Key: key.request(a.shelterId, a.requestId) })),
      ddb.send(new GetCommand({ TableName: table, Key: key.hub(a.hubId) })),
      ddb.send(new GetCommand({ TableName: table, Key: key.shelter(a.shelterId) })),
    ]);

    const bundle = bundleRes.Item as Bundle | undefined;
    const request = requestRes.Item as ShelterRequest | undefined;
    const hub = hubRes.Item as Hub | undefined;
    const shelter = shelterRes.Item as Shelter | undefined;

    if (!bundle) return failure('ALREADY_CLAIMED', { bundleId: a.bundleId });
    if (!request) return failure('REQUEST_CHANGED', { requestId: a.requestId });

    const items = mergeBySku(normaliseItems(bundle.items));
    if (items.length === 0) {
      return failure('INSUFFICIENT_STOCK', { bundleId: a.bundleId, availableQty: 0 });
    }

    // A bundle is claimed WHOLE, and that stayed true when splitBundle (W2b)
    // arrived: splitting is a SEPARATE mutation that produces a correctly
    // sized bundle first, which is then claimed in full by this one. Nothing
    // here takes half of anything. The quantity that moves must be the
    // bundle's own total rather than a number the client chose: the stock
    // Updates below debit each line in full, and a request commit that
    // disagreed with them would break §5's invariant in a way no condition
    // could catch. The client's `qty` is therefore a staleness check, not an
    // input — if the board it was read from no longer matches the bundle, say
    // so with the real number instead of silently claiming a different amount.
    // It is also what makes the split-then-claim pair safe: if another manager
    // splits the bundle in the gap, the size no longer matches and the claim
    // refuses rather than committing the wrong amount.
    const totalQty = items.reduce((sum, li) => sum + li.qty, 0);

    /**
     * The two pre-checks below exist only to give a BETTER message than the
     * transaction's conditions would. They must never pre-empt the race: §3.1
     * is explicit that item [0], the bundle, is the arbiter, and a volunteer
     * who lost needs to hear ALREADY_CLAIMED, not "the shelter changed the
     * request" — which is exactly what a headroom check in front of the
     * transaction said, because the winner had just consumed the headroom.
     * So they run only while the bundle still looks claimable to us; if it
     * does not, fall through and let the transaction return the real verdict.
     */
    const bundleLooksClaimable =
      bundle.status === 'AVAILABLE' && bundle.version === a.expectedBundleVersion;

    if (bundleLooksClaimable && a.qty !== totalQty) {
      return failure('STALE_VERSION', {
        bundleId: a.bundleId,
        requestedQty: a.qty,
        actualQty: totalQty,
        reason: 'BUNDLE_SIZE_CHANGED',
      });
    }

    // Headroom, checked before the transaction so the volunteer is told that
    // the bundle is bigger than what the shelter still needs, rather than
    // being handed item [1]'s "the shelter changed this request".
    const headroom =
      (request.requestedQty ?? 0) - (request.committedQty ?? 0) - (request.deliveredQty ?? 0);
    // ...and only while the REQUEST is current too. A stale version is the
    // §3.3 signal the Amendment Card is built on, and it outranks "the bundle
    // does not fit": the caller must learn the version moved, with the new
    // number, rather than a remark about sizes.
    const requestLooksCurrent = request.version === a.expectedRequestVersion;
    if (bundleLooksClaimable && requestLooksCurrent && totalQty > headroom) {
      return failure('REQUEST_CHANGED', {
        bundleId: a.bundleId,
        requestId: a.requestId,
        currentVersion: request.version,
        requestedQty: request.requestedQty,
        committedQty: request.committedQty,
        deliveredQty: request.deliveredQty,
        headroom,
        bundleTotalQty: totalQty,
        reason: 'BUNDLE_LARGER_THAN_REMAINING_NEED',
      });
    }

    const iso = now().toISOString();
    const runId = runIdFor(a.idempotencyKey);

    // Pickup then drop, in the order the volunteer drives them. Addresses are
    // copied, not referenced: a run is a record of what was agreed, and a hub
    // that later changes its address must not silently rewrite yesterday's run.
    const stops: RunStop[] = [
      {
        kind: 'PICKUP',
        hubId: a.hubId,
        address: hub?.address ?? a.hubId,
        lat: hub?.lat ?? 0,
        lng: hub?.lng ?? 0,
      },
      {
        kind: 'DROP',
        shelterId: a.shelterId,
        address: shelter?.address ?? a.shelterId,
        lat: shelter?.lat ?? 0,
        lng: shelter?.lng ?? 0,
      },
    ];

    const tx = buildClaimTransaction({
      stops,
      bundleId: a.bundleId,
      hubId: a.hubId,
      city: bundle.city,
      requestId: a.requestId,
      shelterId: a.shelterId,
      volunteerId: a.volunteerId,
      volunteerName: a.volunteerName,
      qty: totalQty,
      expectedBundleVersion: a.expectedBundleVersion,
      expectedRequestVersion: a.expectedRequestVersion,
      items,
      maxCommittedQty: request.requestedQty - totalQty,
      runId,
      eventId: newEventId(),
      now: iso,
      tableName: table,
    });

    // Verified against real DynamoDB, not the local harness: under a 10-way
    // race roughly a third of the losers come back as TransactionConflict
    // rather than ConditionalCheckFailed, because DynamoDB cancels a
    // transaction that collides with one already in flight BEFORE evaluating
    // conditions. Those losers carry no failed-item index, so mapping by index
    // would mislabel them. Retry instead: by the next attempt the winner has
    // committed and item [0]'s condition fails honestly as ALREADY_CLAIMED,
    // which is what the volunteer needs to be told.
    for (let attempt = 0; ; attempt++) {
      try {
        await ddb.send(new TransactWriteCommand(tx));
        break;
      } catch (err: unknown) {
        const e = err as { name?: string; CancellationReasons?: Array<{ Code?: string }> };
        if (e.name !== 'TransactionCanceledException') throw err;

        // §5 honest caveat: 25 WCU will throttle a concurrent burst. A throttle
        // is NOT a lost race, and the two must never be reported as one thing.
        if (isThrottle(e.CancellationReasons)) throw err;

        if (isConflict(e.CancellationReasons)) {
          if (attempt < CONFLICT_ATTEMPTS - 1) {
            await sleep(CONFLICT_BACKOFF_MS * 2 ** attempt + Math.random() * CONFLICT_BACKOFF_MS);
            continue;
          }
          // Retries exhausted. Read the table rather than guess which it was.
          const still = await ddb.send(
            new GetCommand({ TableName: table, Key: key.bundle(a.hubId, a.bundleId) }),
          );
          const open = (still.Item as Bundle | undefined)?.status === 'AVAILABLE';
          const code: ErrorCode = open ? 'STALE_VERSION' : 'ALREADY_CLAIMED';
          return failure(code, await contextFor(code, a, 0));
        }

        const { index, code } = mapCancellation(e.CancellationReasons, items.length);
        return failure(code, await contextFor(code, a, index));
      }
    }

    return {
      ok: true,
      data: { runId, bundleId: a.bundleId, requestId: a.requestId, claimedAt: iso, replayed: false },
    };
  }

  /** Enrich the typed error with the facts the recovery UI needs (§3.1 step 2). */
  async function contextFor(code: ErrorCode, a: ClaimBundleInput, index: number): Promise<ErrorContext> {
    const base: ErrorContext = { bundleId: a.bundleId, requestId: a.requestId, failedItemIndex: index };

    if (code === 'ALREADY_CLAIMED') {
      const r = await ddb.send(new GetCommand({ TableName: table, Key: key.bundle(a.hubId, a.bundleId) }));
      const b = r.Item as Bundle | undefined;
      return {
        ...base,
        claimedBy: b?.claimedByName ?? b?.claimedBy,
        claimedAt: b?.claimedAt,
        currentVersion: b?.version,
      };
    }

    if (code === 'REQUEST_CHANGED') {
      const r = await ddb.send(new GetCommand({ TableName: table, Key: key.request(a.shelterId, a.requestId) }));
      const req = r.Item as ShelterRequest | undefined;
      return { ...base, currentVersion: req?.version, requestedQty: req?.requestedQty, items: req?.items };
    }

    if (code === 'INSUFFICIENT_STOCK') {
      const b = await ddb.send(new GetCommand({ TableName: table, Key: key.bundle(a.hubId, a.bundleId) }));
      const lines = mergeBySku(normaliseItems((b.Item as Bundle | undefined)?.items));
      // The stock band starts at index 2, so `index - 2` names the SKU that
      // actually lost — not `items[0]`, which on a multi-SKU bundle would
      // report the wrong goods and send the volunteer to check the wrong shelf.
      const line = lines[index - 2] ?? lines[0];
      if (!line) return base;
      const s = await ddb.send(
        new GetCommand({ TableName: table, Key: key.hubStock(a.hubId, line.category, line.size) }),
      );
      return {
        ...base,
        sku: makeSku(line.category, line.size),
        availableQty: (s.Item as { allocated?: number } | undefined)?.allocated ?? 0,
        requestedQty: line.qty,
      };
    }

    return base;
  }

  /**
   * W5.3 — "Claimed 3s ago by Priya — here are 3 similar bundles nearby" IS the
   * product. One Query on GSI1 plus one BatchGet, run only on the losing path.
   */
  async function findAlternatives(shelterId: string, excludeBundleId: string): Promise<BundleAlternative[]> {
    const shelterRes = await ddb.send(new GetCommand({ TableName: table, Key: key.shelter(shelterId) }));
    const shelter = shelterRes.Item as Shelter | undefined;
    if (!shelter) return [];

    const board = await ddb.send(
      new QueryCommand({
        TableName: table,
        IndexName: 'GSI1',
        KeyConditionExpression: 'GSI1PK = :pk',
        ExpressionAttributeValues: { ':pk': gsi1.statusPk('AVAILABLE', shelter.city) },
        Limit: 25,
      }),
    );

    const bundles = ((board.Items ?? []) as Bundle[]).filter((b) => b.bundleId && b.bundleId !== excludeBundleId);
    if (bundles.length === 0) return [];

    const hubIds = [...new Set(bundles.map((b) => b.hubId))];
    const hubsRes = await ddb.send(
      new BatchGetCommand({ RequestItems: { [table]: { Keys: hubIds.map((h) => key.hub(h)) } } }),
    );
    const hubs = new Map(((hubsRes.Responses?.[table] ?? []) as Hub[]).map((h) => [h.hubId, h]));

    return bundles
      .map((b) => {
        const hub = hubs.get(b.hubId);
        const distanceKm = hub ? haversineKm(hub, shelter) : Number.POSITIVE_INFINITY;
        return {
          bundleId: b.bundleId,
          hubId: b.hubId,
          hubName: hub?.name ?? b.hubId,
          code: b.code,
          items: normaliseItems(b.items),
          totalQty: b.totalQty,
          distanceKm,
          reason: `${b.totalQty} units at ${hub?.name ?? b.hubId}, ${formatKm(distanceKm)} from the shelter`,
        };
      })
      .sort((x, y) => x.distanceKm - y.distanceKm)
      .slice(0, 3);
  }

  return { claimBundle, findAlternatives };
}

function failure(code: ErrorCode, context: ErrorContext): Result<ClaimBundleOutput> {
  return { ok: false, error: { code, message: ERROR_MESSAGES[code], context } };
}

/** `items` may arrive as AWSJSON (a string) or already parsed. */
function normaliseItems(raw: unknown): Bundle['items'] {
  if (!raw) return [];
  if (typeof raw === 'string') {
    try {
      return JSON.parse(raw) as Bundle['items'];
    } catch {
      return [];
    }
  }
  return raw as Bundle['items'];
}
