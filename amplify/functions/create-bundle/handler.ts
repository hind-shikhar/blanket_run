/**
 * amplify/functions/create-bundle/handler.ts — OWNER: Kinjal, W2.
 *
 * Implemented by Shikhar on 18 Dec to unblock the 20:00 golden path; Kinjal
 * owns it from here.
 *
 * §5 transition table, row 2:  createBundle → available −q, allocated +q,
 * bundle status → AVAILABLE. The goods do not leave the hub; they stop being
 * loose and start belonging to a pickup-able unit. That is why a volunteer's
 * later hold moves no counter at all (§5, "read the two no-op rows carefully").
 *
 * One transaction: N stock rows + the BUNDLE# item + a BUNDLE_CREATED ledger
 * event. Each stock line carries `available >= qty`, so a bundle can never be
 * built from stock that two managers both tried to spend — the second one gets
 * INSUFFICIENT_STOCK with the real number, not a generic failure (§W2).
 */

import { TransactWriteCommand, GetCommand, BatchGetCommand } from '@aws-sdk/lib-dynamodb';
import { key, gsi1, sku as makeSku, type Hub, type LineItem } from '@blanket-run/domain';
import { randomUUID } from 'node:crypto';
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

/**
 * A short human code, printed and read aloud at the hub gate (§W2.3). Base32
 * without I/O/0/1 so "B-4F2" cannot be misheard or mistyped at 6am.
 */
const ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
const humanCode = () => {
  const n = randomUUID().replace(/-/g, '');
  let out = '';
  for (let i = 0; i < 3; i++) {
    out += ALPHABET[parseInt(n.slice(i * 2, i * 2 + 2), 16) % ALPHABET.length];
  }
  return `B-${out}`;
};

export const handler: Schema['createBundle']['functionHandler'] = async (event) => {
  const { hubId, items: rawItems, actor } = event.arguments;

  const items = parseLineItems(rawItems);
  if (typeof items === 'string') return fail('VALIDATION', items);

  // The bundle needs its hub's city for the board partition (§5 GSI1).
  const hubRes = await ddb.send(
    new GetCommand({ TableName: TABLE, Key: key.hub(hubId) }),
  );
  const hub = hubRes.Item as Hub | undefined;
  if (!hub) return fail('NOT_FOUND', `No such hub: ${hubId}`, { hubId });

  const at = nowIso();
  const bundleId = humanCode();
  const totalQty = items.reduce((s, i) => s + i.qty, 0);
  const primary = items[0] as LineItem;

  const stockUpdates = items.map((li) => ({
    Update: {
      TableName: TABLE,
      Key: key.hubStock(hubId, li.category, li.size),
      // §2.1 — a delta, never an assignment.
      UpdateExpression:
        'SET #updatedAt = :at ADD #available :neg, #allocated :qty, #version :one',
      ConditionExpression: '#available >= :qty',
      ExpressionAttributeNames: {
        '#available': 'available',
        '#allocated': 'allocated',
        '#version': 'version',
        '#updatedAt': 'updatedAt',
      },
      ExpressionAttributeValues: { ':qty': li.qty, ':neg': -li.qty, ':one': 1, ':at': at },
    },
  }));

  try {
    await ddb.send(
      new TransactWriteCommand({
        TransactItems: [
          ...stockUpdates,
          {
            Put: {
              TableName: TABLE,
              Item: {
                ...key.bundle(hubId, bundleId),
                ...gsi1.bundle('AVAILABLE', hub.city, primary.category, at),
                bundleId,
                hubId,
                city: hub.city,
                items,
                totalQty,
                status: 'AVAILABLE',
                version: 0,
                createdAt: at,
                updatedAt: at,
                ...(actor ? { createdBy: actor } : {}),
              },
              // A human code could in principle repeat. Never overwrite a bundle.
              ConditionExpression: 'attribute_not_exists(PK)',
            },
          },
          ledgerPut({
            hubId,
            type: 'BUNDLE_CREATED',
            at,
            bundleId,
            delta: totalQty,
            sku: makeSku(primary.category, primary.size),
            ...(actor ? { actor } : {}),
            reason: `${items.length} line(s), ${totalQty} units`,
          }),
        ],
      }),
    );
  } catch (err) {
    const e = err as { name?: string; CancellationReasons?: Array<{ Code?: string }> };
    if (e.name !== 'TransactionCanceledException') {
      return fail('STALE_VERSION', `Bundle creation failed: ${e.name ?? 'unknown'}`, { hubId });
    }

    const idx = firstFailedIndex(e.CancellationReasons);

    // The bundle Put is the item just past the stock lines.
    if (idx === items.length) {
      return fail('RUN_ALREADY_EXISTS', 'Bundle code collided — retry.', { bundleId });
    }

    // A stock line lost. Tell the manager the real number so the UI can offer
    // to cap the bundle (§W2 failure path) instead of saying "try again".
    const line = items[idx] ?? primary;
    const stock = await ddb.send(
      new BatchGetCommand({
        RequestItems: {
          [TABLE]: { Keys: [key.hubStock(hubId, line.category, line.size)] },
        },
      }),
    );
    const row = stock.Responses?.[TABLE]?.[0] as { available?: number } | undefined;
    return fail(
      'INSUFFICIENT_STOCK',
      `Only ${row?.available ?? 0} × ${line.category}/${line.size} available at this hub, ` +
        `and the bundle asks for ${line.qty}.`,
      {
        hubId,
        sku: makeSku(line.category, line.size),
        requestedQty: line.qty,
        availableQty: row?.available ?? 0,
        failedItemIndex: idx,
      },
    );
  }

  return ok({ bundleId, hubId, city: hub.city, items, totalQty, status: 'AVAILABLE', version: 0, createdAt: at });
};
