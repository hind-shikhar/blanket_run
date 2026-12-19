/**
 * amplify/functions/amend-request/handler.ts — OWNER: Parth, W8.
 *
 * ★ THE SECOND GRADED REQUIREMENT (§3.3, §7 W8). Implemented by Shikhar on
 * 18 Dec; Parth owns it from here.
 *
 * A shelter's needs change while a volunteer is already driving. Three things
 * must be true afterwards:
 *
 *   1. `version` is bumped on EVERY edit. This is not bookkeeping — item (b) of
 *      the claim transaction (§3.1) conditions on `#version = :expRequestVersion`.
 *      An amendment that does not bump it lets an in-flight claim commit against
 *      an order that no longer exists. Shikhar depends on this; do not remove it.
 *   2. The diff is computed server-side and stored on the item, so the card, the
 *      subscription payload and the audit trail cannot disagree (see
 *      packages/domain/amendment.ts).
 *   3. The amendment must not silently strand quantity already in transit. If a
 *      volunteer has committed 40 units and the shelter cuts the ask to 25, the
 *      edit is refused rather than leaving `committedQty > requestedQty` — which
 *      would break the §5 invariant and strand 15 units in a van with nowhere
 *      to go. The shelter is told exactly how much is already on the road.
 */

import { UpdateCommand, GetCommand } from '@aws-sdk/lib-dynamodb';
import {
  key,
  gsi1,
  diffItems,
  describeDiff,
  isMaterial,
  type ShelterRequest,
  type LineItem,
} from '@blanket-run/domain';
import type { Schema } from '../../data/resource.js';
import { ddb, TABLE, ok, fail, parseLineItems, nowIso } from '../shared/lambda-util.js';

const PRIORITY_SORT: Record<string, string> = {
  CRITICAL: '1-CRITICAL',
  HIGH: '2-HIGH',
  NORMAL: '3-NORMAL',
};

export const handler: Schema['amendRequest']['functionHandler'] = async (event) => {
  const { shelterId, requestId, items: rawItems, expectedVersion, actor } = event.arguments;

  const items = parseLineItems(rawItems);
  if (typeof items === 'string') return fail('VALIDATION', items);

  const res = await ddb.send(
    new GetCommand({ TableName: TABLE, Key: key.request(shelterId, requestId) }),
  );
  const request = res.Item as ShelterRequest | undefined;
  if (!request) return fail('NOT_FOUND', `No such request: ${requestId}`, { requestId });

  if (request.version !== expectedVersion) {
    return fail(
      'STALE_VERSION',
      `This request was edited by someone else — you were looking at v${expectedVersion}, ` +
        `it is now v${request.version}. Reload and amend again.`,
      { requestId, expectedVersion, actualVersion: request.version },
    );
  }

  if (request.status === 'CLOSED') {
    return fail('REQUEST_CHANGED', 'This request is already closed — it has been fully delivered.', { requestId });
  }

  const before = (request.items ?? []) as LineItem[];
  const diff = diffItems(before, items);
  if (diff.length === 0) {
    return fail('VALIDATION', 'Nothing changed — the items are identical.', { requestId });
  }

  const requestedQty = items.reduce((s, i) => s + i.qty, 0);
  const committedQty = request.committedQty ?? 0;
  const deliveredQty = request.deliveredQty ?? 0;

  // Rule 3 above. Reality wins over plan (§2.4): goods already in a van are a
  // fact, and an edit may not pretend otherwise.
  if (requestedQty < committedQty + deliveredQty) {
    return fail(
      'REQUEST_CHANGED',
      `${committedQty} unit(s) are already on the road and ${deliveredQty} delivered. ` +
        `This request cannot be cut below ${committedQty + deliveredQty}. ` +
        `Call the volunteer to redirect the surplus instead.`,
      { requestId, requestedQty, committedQty, deliveredQty, floor: committedQty + deliveredQty },
    );
  }

  const at = nowIso();
  const fullyMet = requestedQty > 0 && deliveredQty >= requestedQty;
  /**
   * AMENDED is not "this was edited" — it is "a volunteer is already driving to
   * this and the order moved under them", which is the whole of §3.3. An edit to
   * a need nobody has claimed yet produces a plain OPEN need.
   *
   * This matters because item [1] of the claim transaction conditions on
   * `status = 'OPEN'`. Marking every edit AMENDED would make an edited need
   * permanently unclaimable: no volunteer could ever take it, and nothing in the
   * system would ever set it back to OPEN. The shelter would watch its most
   * urgent request sit on the board untouched, and the cause would be invisible.
   */
  const status = fullyMet ? 'CLOSED' : committedQty > 0 ? 'AMENDED' : 'OPEN';
  // AMENDED and OPEN both stay on the OPEN board partition: the need is live
  // either way, and a volunteer must still be able to find it (§5).
  const g = gsi1.request(
    status === 'CLOSED' ? 'CLOSED' : 'OPEN',
    request.city,
    PRIORITY_SORT[request.priority] ?? request.priority,
    request.neededBy ?? '9999-12-31T00:00:00.000Z',
  );

  try {
    const updated = await ddb.send(
      new UpdateCommand({
        TableName: TABLE,
        Key: key.request(shelterId, requestId),
        UpdateExpression:
          'SET #items = :items, #requestedQty = :rq, #status = :status, ' +
          '#amendmentDiff = :diff, #amendmentSummary = :summary, #amendmentMaterial = :material, ' +
          '#amendedAt = :at, #updatedAt = :at, #gpk = :gpk, #gsk = :gsk' +
          (actor ? ', #amendedBy = :actor' : '') +
          ' ADD #version :one',
        // Re-assert the version inside the write. The read above is advisory;
        // this is what actually makes the edit safe against a concurrent amend.
        ConditionExpression: '#version = :expected',
        ExpressionAttributeNames: {
          '#items': 'items',
          '#requestedQty': 'requestedQty',
          '#status': 'status',
          '#amendmentDiff': 'amendmentDiff',
          '#amendmentSummary': 'amendmentSummary',
          '#amendmentMaterial': 'amendmentMaterial',
          '#amendedAt': 'amendedAt',
          '#updatedAt': 'updatedAt',
          '#version': 'version',
          '#gpk': 'GSI1PK',
          '#gsk': 'GSI1SK',
          ...(actor ? { '#amendedBy': 'amendedBy' } : {}),
        },
        ExpressionAttributeValues: {
          ':items': items,
          ':rq': requestedQty,
          ':status': status,
          ':diff': diff,
          ':summary': describeDiff(diff),
          ':material': isMaterial(diff),
          ':at': at,
          ':gpk': g.GSI1PK,
          ':gsk': g.GSI1SK,
          ':expected': expectedVersion,
          ':one': 1,
          ...(actor ? { ':actor': actor } : {}),
        },
        ReturnValues: 'ALL_NEW',
      }),
    );

    const next = updated.Attributes as ShelterRequest | undefined;
    return ok({
      requestId,
      shelterId,
      version: next?.version ?? expectedVersion + 1,
      status,
      items,
      requestedQty,
      committedQty,
      deliveredQty,
      diff,
      summary: describeDiff(diff),
      material: isMaterial(diff),
      amendedAt: at,
    });
  } catch (err) {
    const e = err as { name?: string };
    if (e.name === 'ConditionalCheckFailedException') {
      return fail(
        'STALE_VERSION',
        'Someone amended this request a moment before you did. Reload and try again.',
        { requestId, expectedVersion },
      );
    }
    return fail('STALE_VERSION', `Amendment failed: ${e.name ?? 'unknown'}`, { requestId });
  }
};
