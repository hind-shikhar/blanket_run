/**
 * amplify/functions/start-run/handler.ts — OWNER: Aaryaa, W7 (§9 item 6).
 *
 * The volunteer has collected the bundle at the hub and is driving to the
 * shelter. That is the only fact this mutation records, and it is a fact
 * nothing else in the system can infer:
 *
 *   claimBundle  -> RUN#CLAIMED#<runId>       "this bundle is mine"
 *   startRun     -> RUN#IN_PROGRESS#<runId>   "I have it, I am on the road"
 *   confirmDelivery -> RUN#DELIVERED#<runId>  "this is what I handed over"
 *
 * Why it is worth a Lambda rather than a flag on the claim. §5 access pattern 7
 * reads a volunteer's active run as `SK begins_with RUN#IN_PROGRESS`. If a claim
 * wrote that status directly, the partition would mean "someone tapped Claim",
 * which is not the same thing as a van being out — and the hub, looking at its
 * own floor, needs to know the difference between a bundle that is spoken for
 * and a bundle that has actually gone. §2.4 (reality wins over plan) applies to
 * departure exactly as it applies to delivery.
 *
 * The run's status lives in its SORT KEY (§5), so the move is a Delete + Put in
 * one transaction, mirroring confirm-delivery. Nothing here touches stock: the
 * goods moved from `allocated` to `committed` at claim time and stay there until
 * they are handed over. A departure changes custody, not counters — so this
 * writes a ledger event and no stock delta, which is §2.2 working as intended.
 */

import { TransactWriteCommand, GetCommand } from '@aws-sdk/lib-dynamodb';
import { key, type Run } from '@blanket-run/domain';
import type { Schema } from '../../data/resource.js';
import { ddb, TABLE, ok, fail, ledgerPut, firstFailedIndex, nowIso } from '../shared/lambda-util.js';

export const handler: Schema['startRun']['functionHandler'] = async (event) => {
  const { runId, volunteerId, actor } = event.arguments;

  const res = await ddb.send(
    new GetCommand({ TableName: TABLE, Key: key.run(volunteerId, 'CLAIMED', runId) }),
  );
  const run = res.Item as Run | undefined;

  if (!run) {
    // Distinguish "already started" from "no such run". A volunteer who taps
    // twice on a bad connection deserves "you are already on the road", not
    // "that run does not exist" — the second reads as data loss.
    const started = await ddb.send(
      new GetCommand({ TableName: TABLE, Key: key.run(volunteerId, 'IN_PROGRESS', runId) }),
    );
    if (started.Item) {
      const already = started.Item as Run;
      return ok({
        runId,
        volunteerId,
        status: 'IN_PROGRESS',
        startedAt: already.startedAt ?? null,
        alreadyStarted: true,
      });
    }
    return fail('NOT_FOUND', 'No claimed run with that id for this volunteer.', {
      runId,
      volunteerId,
    });
  }

  const at = nowIso();

  try {
    await ddb.send(
      new TransactWriteCommand({
        TransactItems: [
          // [0] Leave the CLAIMED partition. Conditioned on the row still being
          //     there, so two taps cannot both believe they moved it.
          {
            Delete: {
              TableName: TABLE,
              Key: key.run(volunteerId, 'CLAIMED', runId),
              ConditionExpression: 'attribute_exists(PK)',
            },
          },
          // [1] Arrive in IN_PROGRESS, stamped with when they actually set off.
          {
            Put: {
              TableName: TABLE,
              Item: {
                ...run,
                ...key.run(volunteerId, 'IN_PROGRESS', runId),
                status: 'IN_PROGRESS',
                startedAt: at,
                updatedAt: at,
              },
              ConditionExpression: 'attribute_not_exists(PK)',
            },
          },
          // [2] The ledger. No delta: custody moved, stock did not (§2.2).
          ledgerPut({
            hubId: run.hubId,
            type: 'RUN_STARTED',
            at,
            runId,
            bundleId: run.bundleId,
            requestId: run.requestId,
            ...(actor ? { actor } : {}),
            reason: `${volunteerId} collected ${run.bundleId} and left for ${run.shelterId}`,
          }),
        ],
      }),
    );
  } catch (err) {
    const e = err as { name?: string; CancellationReasons?: Array<{ Code?: string }> };
    if (e.name !== 'TransactionCanceledException') {
      return fail('STALE_VERSION', `Could not start the run: ${e.name ?? 'unknown'}`, { runId });
    }
    const idx = firstFailedIndex(e.CancellationReasons);
    // [0] gone, or [1] already present: both mean somebody started it between
    // our read and our write. Same truthful answer either way.
    if (idx === 0 || idx === 1) {
      return fail('RUN_ALREADY_EXISTS', 'This run has already been started.', { runId });
    }
    return fail('STALE_VERSION', 'Could not start the run; please try again.', { runId });
  }

  return ok({
    runId,
    volunteerId,
    bundleId: run.bundleId,
    shelterId: run.shelterId,
    hubId: run.hubId,
    status: 'IN_PROGRESS',
    startedAt: at,
    alreadyStarted: false,
  });
};
