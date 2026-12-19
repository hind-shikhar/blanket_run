/**
 * amplify/functions/confirm-delivery/handler.ts — OWNER: Parth, W7.
 *
 * Implemented by Shikhar on 18 Dec; Parth owns it from here. Aaryaa builds the
 * screen that calls it, but the write lands on REQ#, so §9 makes it Parth's.
 *
 * §5 transition table, row 4:  confirmDelivery → committed −q, and the quantity
 * LEAVES the stock row entirely. Delivered goods are not a counter; they are
 * gone. The §5 invariant holds because the ledger keeps the history:
 *   available + allocated + committed + Σ(DELIVERED) == Σ(INTAKE)
 *
 * §2.4 — reality wins over plan. The volunteer types what was actually handed
 * over, not what the run planned. If those differ, the difference is recorded
 * as a VARIANCE event with a reason rather than quietly reconciled, because a
 * shelter that received 25 of 40 blankets needs that visible, and §3.4 says
 * stock accuracy must be provable from the ledger alone.
 *
 * The run's status lives in its SORT KEY (RUN#<status>#<runId>, §5), so moving
 * IN_PROGRESS → DELIVERED is a Delete + Put, not an Update. Both sit inside the
 * same transaction, so a run can never exist twice or vanish.
 *
 * Only an IN_PROGRESS run can be delivered. A run still sitting in CLAIMED has
 * not been collected from the hub, and nothing can be handed over at a shelter
 * that was never picked up — see startRun (W7).
 */

import { TransactWriteCommand, GetCommand } from '@aws-sdk/lib-dynamodb';
import {
  key,
  gsi1,
  sku as makeSku,
  type Run,
  type ShelterRequest,
  type LineItem,
} from '@blanket-run/domain';
import type { Schema } from '../../data/resource.js';
import {
  ddb,
  TABLE,
  ok,
  fail,
  ledgerPut,
  parseLineItems,
  firstFailedIndex,
  nowIso,
} from '../shared/lambda-util.js';

const PRIORITY_SORT: Record<string, string> = {
  CRITICAL: '1-CRITICAL',
  HIGH: '2-HIGH',
  NORMAL: '3-NORMAL',
};

export const handler: Schema['confirmDelivery']['functionHandler'] = async (event) => {
  const {
    runId, volunteerId, shelterId, requestId, hubId, deliveredItems: raw, receivedBy,
  } = event.arguments;

  const delivered = parseLineItems(raw);
  if (typeof delivered === 'string') return fail('VALIDATION', delivered);

  const [runRes, reqRes] = await Promise.all([
    ddb.send(new GetCommand({
      TableName: TABLE, Key: key.run(volunteerId, 'IN_PROGRESS', runId),
    })),
    ddb.send(new GetCommand({ TableName: TABLE, Key: key.request(shelterId, requestId) })),
  ]);

  const run = runRes.Item as Run | undefined;
  const request = reqRes.Item as ShelterRequest | undefined;
  if (!run) {
    // A run that is still CLAIMED exists; it just has not left the hub. Saying
    // "no such run" there would be a lie, and the volunteer's recovery is one
    // tap away, so name it: they have not told us they collected the bundle.
    const claimed = await ddb.send(new GetCommand({
      TableName: TABLE, Key: key.run(volunteerId, 'CLAIMED', runId),
    }));
    if (claimed.Item) {
      return fail(
        'VALIDATION',
        'This run has not been started yet. Confirm you have collected the bundle ' +
          'from the hub first.',
        { runId, volunteerId, status: 'CLAIMED' },
      );
    }
    return fail('NOT_FOUND', 'No run in progress with that id for this volunteer.', {
      runId, volunteerId,
    });
  }
  if (!request) return fail('NOT_FOUND', `No such request: ${requestId}`, { requestId });

  const at = nowIso();
  const planned = (run.snapshotItems ?? []) as LineItem[];
  const deliveredQty = delivered.reduce((s, i) => s + i.qty, 0);
  const plannedQty = planned.reduce((s, i) => s + i.qty, 0);

  // Committed is what this run is holding. You cannot hand over more than that.
  if (deliveredQty > plannedQty) {
    return fail(
      'VALIDATION',
      `This run is carrying ${plannedQty} unit(s); you cannot deliver ${deliveredQty}.`,
      { runId, plannedQty, deliveredQty },
    );
  }

  const alreadyDelivered = request.deliveredQty ?? 0;
  const totalDelivered = alreadyDelivered + deliveredQty;
  const fullyMet = totalDelivered >= (request.requestedQty ?? 0);
  const nextStatus = fullyMet ? 'CLOSED' : 'PARTIAL';

  // Any shortfall returns to `available` — the goods are still in the van and
  // still real. Dropping them from every counter is how stock silently leaks.
  const shortfall = plannedQty - deliveredQty;

  const stockUpdates = planned.map((li) => {
    const got = delivered.find((d) => d.category === li.category && d.size === li.size);
    const handedOver = got?.qty ?? 0;
    const returned = li.qty - handedOver;
    return {
      Update: {
        TableName: TABLE,
        Key: key.hubStock(hubId, li.category, li.size),
        UpdateExpression:
          'SET #updatedAt = :at ADD #committed :negCommitted' +
          (returned > 0 ? ', #available :returned' : '') +
          ', #version :one',
        // Never let committed go negative — that is the invariant breaking.
        ConditionExpression: '#committed >= :line',
        ExpressionAttributeNames: {
          '#committed': 'committed',
          '#version': 'version',
          '#updatedAt': 'updatedAt',
          ...(returned > 0 ? { '#available': 'available' } : {}),
        },
        ExpressionAttributeValues: {
          ':negCommitted': -li.qty,
          ':line': li.qty,
          ':one': 1,
          ':at': at,
          ...(returned > 0 ? { ':returned': returned } : {}),
        },
      },
    };
  });

  const g = gsi1.request(
    nextStatus,
    request.city,
    PRIORITY_SORT[request.priority] ?? request.priority,
    request.neededBy ?? '9999-12-31T00:00:00.000Z',
  );

  try {
    await ddb.send(
      new TransactWriteCommand({
        TransactItems: [
          ...stockUpdates,
          {
            // The request: delivered goes up, committed comes down, status moves.
            Update: {
              TableName: TABLE,
              Key: key.request(shelterId, requestId),
              UpdateExpression:
                'SET #status = :status, #updatedAt = :at, #gpk = :gpk, #gsk = :gsk ' +
                'ADD #deliveredQty :dq, #committedQty :negCommitted, #version :one',
              ConditionExpression: '#committedQty >= :committedBack',
              ExpressionAttributeNames: {
                '#status': 'status',
                '#updatedAt': 'updatedAt',
                '#deliveredQty': 'deliveredQty',
                '#committedQty': 'committedQty',
                '#version': 'version',
                '#gpk': 'GSI1PK',
                '#gsk': 'GSI1SK',
              },
              ExpressionAttributeValues: {
                ':status': nextStatus,
                ':at': at,
                ':dq': deliveredQty,
                ':negCommitted': -plannedQty,
                ':committedBack': plannedQty,
                ':one': 1,
                ':gpk': g.GSI1PK,
                ':gsk': g.GSI1SK,
              },
            },
          },
          // Status is in the sort key, so the run moves partitions: delete, then
          // put. Atomic, so it is never absent and never duplicated.
          { Delete: { TableName: TABLE, Key: key.run(volunteerId, 'IN_PROGRESS', runId) } },
          {
            Put: {
              TableName: TABLE,
              Item: {
                ...run,
                ...key.run(volunteerId, 'DELIVERED', runId),
                status: 'DELIVERED',
                deliveredItems: delivered,
                deliveredQty,
                plannedQty,
                variance: deliveredQty - plannedQty,
                deliveredAt: at,
                updatedAt: at,
                ...(receivedBy ? { receivedBy } : {}),
              },
              ConditionExpression: 'attribute_not_exists(PK)',
            },
          },
          ledgerPut({
            hubId,
            type: 'DELIVERED',
            at,
            runId,
            requestId,
            delta: -deliveredQty,
            sku: delivered[0] ? makeSku(delivered[0].category, delivered[0].size) : undefined,
            ...(receivedBy ? { actor: receivedBy } : {}),
            reason: `${deliveredQty}/${plannedQty} delivered to ${shelterId}`,
          }),
          // §2.4 — the gap is a fact, recorded as its own event so the drift
          // report in [v2] can replay it without guessing.
          ...(shortfall > 0
            ? [
                ledgerPut({
                  hubId,
                  type: 'VARIANCE',
                  at,
                  runId,
                  requestId,
                  delta: shortfall,
                  ...(receivedBy ? { actor: receivedBy } : {}),
                  reason:
                    `planned ${plannedQty}, delivered ${deliveredQty}; ` +
                    `${shortfall} returned to available at ${hubId}`,
                }),
              ]
            : []),
        ],
      }),
    );
  } catch (err) {
    const e = err as { name?: string; CancellationReasons?: Array<{ Code?: string }> };
    if (e.name !== 'TransactionCanceledException') {
      return fail('STALE_VERSION', `Delivery failed: ${e.name ?? 'unknown'}`, { runId });
    }
    const idx = firstFailedIndex(e.CancellationReasons);
    if (idx >= 0 && idx < stockUpdates.length) {
      const line = planned[idx];
      return fail(
        'INSUFFICIENT_STOCK',
        'The hub no longer shows these goods as in transit. Someone else may have ' +
          'already confirmed this delivery.',
        { runId, hubId, sku: line ? makeSku(line.category, line.size) : null, failedItemIndex: idx },
      );
    }
    if (idx === stockUpdates.length) {
      return fail(
        'REQUEST_CHANGED',
        'This request no longer shows that quantity in transit — it may have been ' +
          'amended or already confirmed.',
        { requestId, failedItemIndex: idx },
      );
    }
    return fail('RUN_ALREADY_EXISTS', 'This run was already confirmed as delivered.', { runId });
  }

  return ok({
    runId,
    requestId,
    shelterId,
    deliveredItems: delivered,
    deliveredQty,
    plannedQty,
    variance: deliveredQty - plannedQty,
    returnedToAvailable: shortfall,
    requestStatus: nextStatus,
    deliveredAt: at,
    ...(receivedBy ? { receivedBy } : {}),
  });
};
