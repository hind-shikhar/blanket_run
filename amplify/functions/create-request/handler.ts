/**
 * amplify/functions/create-request/handler.ts — OWNER: Parth, W3.
 *
 * Implemented by Shikhar on 18 Dec to unblock the 20:00 golden path; Parth
 * owns it from here.
 *
 * Writes one REQ# item with version=0, status=OPEN, and the GSI1 keys that put
 * it on the public board: GSI1PK=STATUS#OPEN#<city>, GSI1SK=<priority>#<neededBy>.
 * That sort key is why the board shows CRITICAL-before-NORMAL and soonest-first
 * without a second index (§5).
 *
 * Touches no stock counter — a request is an ask, not a movement (§5), so there
 * is no ledger event either: the ledger is keyed LEDGER#<hubId> and a request
 * has no hub until a volunteer claims a bundle against it.
 */

import { PutCommand, GetCommand } from '@aws-sdk/lib-dynamodb';
import { key, gsi1, PRIORITIES, type Shelter } from '@blanket-run/domain';
import { randomUUID } from 'node:crypto';
import type { Schema } from '../../data/resource.js';
import { ddb, TABLE, ok, fail, parseLineItems, nowIso } from '../shared/lambda-util.js';

/** Sorts lexicographically in the order a dispatcher reads it: worst first. */
const PRIORITY_SORT: Record<string, string> = {
  CRITICAL: '1-CRITICAL',
  HIGH: '2-HIGH',
  NORMAL: '3-NORMAL',
};

export const handler: Schema['createRequest']['functionHandler'] = async (event) => {
  const { shelterId, items: rawItems, priority, neededBy, actor } = event.arguments;

  const items = parseLineItems(rawItems);
  if (typeof items === 'string') return fail('VALIDATION', items);
  if (!(PRIORITIES as readonly string[]).includes(priority)) {
    return fail('VALIDATION', `priority must be one of ${PRIORITIES.join(' | ')}`);
  }

  const shelterRes = await ddb.send(
    new GetCommand({ TableName: TABLE, Key: key.shelter(shelterId) }),
  );
  const shelter = shelterRes.Item as Shelter | undefined;
  if (!shelter) return fail('NOT_FOUND', `No such shelter: ${shelterId}`, { shelterId });

  const at = nowIso();
  // A far-future sentinel keeps "no deadline" sorting last instead of first.
  const by = neededBy ?? '9999-12-31T00:00:00.000Z';
  const requestId = `R-${randomUUID().slice(0, 8).toUpperCase()}`;
  const requestedQty = items.reduce((s, i) => s + i.qty, 0);

  try {
    await ddb.send(
      new PutCommand({
        TableName: TABLE,
        Item: {
          ...key.request(shelterId, requestId),
          ...gsi1.request('OPEN', shelter.city, PRIORITY_SORT[priority] ?? priority, by),
          requestId,
          shelterId,
          city: shelter.city,
          items,
          requestedQty,
          committedQty: 0,
          deliveredQty: 0,
          priority,
          status: 'OPEN',
          version: 0,
          neededBy: by,
          createdAt: at,
          updatedAt: at,
          ...(actor ? { createdBy: actor } : {}),
        },
        ConditionExpression: 'attribute_not_exists(PK)',
      }),
    );
  } catch (err) {
    const e = err as { name?: string };
    return fail('STALE_VERSION', `Could not post the need: ${e.name ?? 'unknown'}`, { shelterId });
  }

  return ok({
    requestId,
    shelterId,
    city: shelter.city,
    items,
    requestedQty,
    committedQty: 0,
    deliveredQty: 0,
    priority,
    status: 'OPEN',
    version: 0,
    neededBy: by,
    createdAt: at,
  });
};
