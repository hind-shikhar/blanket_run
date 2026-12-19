/**
 * amplify/functions/donation-intake/handler.ts — OWNER: Kinjal, W1.
 *
 * Implemented by Shikhar on 18 Dec to unblock the 20:00 golden path; Kinjal
 * owns it from here. The contract was already frozen, so only this body is new.
 *
 * §5 transition table, row 1:  createDonationIntake → available +q.
 * Nothing else moves. Intake has no upstream and no contention — it is the only
 * operation in the system that creates quantity out of nothing.
 *
 * Two rules shape the body:
 *   §2.1  Never SET a counter. ADD a delta, always.
 *   §2.2  Every state change writes a LEDGER# event in the SAME transaction.
 *
 * WORN goods do NOT enter `available`. §5 says only NEW|GOOD are dispatchable
 * and WORN routes to a recycling bucket, so WORN lands in a separate `recycle`
 * counter under its own ledger type. Putting it in `available` would let a
 * volunteer drive across Delhi for a bundle of unusable blankets, and would
 * silently corrupt the §5 invariant, which counts dispatchable stock only.
 */

import { TransactWriteCommand, GetCommand } from '@aws-sdk/lib-dynamodb';
import { key, sku as makeSku, type Hub } from '@blanket-run/domain';
import type { Schema } from '../../data/resource.js';
import {
  ddb,
  TABLE,
  ok,
  fail,
  ledgerPut,
  isCategory,
  isSize,
  isCondition,
  nowIso,
} from '../shared/lambda-util.js';

export const handler: Schema['createDonationIntake']['functionHandler'] = async (event) => {
  const { hubId, category, size, condition, qty, actor } = event.arguments;

  if (!isCategory(category)) return fail('VALIDATION', `Unknown category: ${category}`);
  if (!isSize(size)) return fail('VALIDATION', `Unknown size: ${size}`);
  if (!isCondition(condition)) return fail('VALIDATION', `Unknown condition: ${condition}`);
  if (!Number.isInteger(qty) || qty <= 0) {
    return fail('VALIDATION', 'qty must be a positive integer');
  }

  /**
   * The hub has to exist.
   *
   * Without this the STOCK# row is simply upserted under whatever hubId was
   * typed, and a mistyped one creates a shelf at a hub nobody can see: the hub
   * list is built from the ORG# partition of GSI1, so the goods appear on no
   * console, and createBundle — which DOES check — then refuses to bundle them
   * for ever. A donation is silently swallowed by a typo, which is exactly the
   * stale-spreadsheet failure this system exists to remove. Found by
   * scripts/edge-cases.ts, not by the golden path, which only ever uses hubs
   * that exist.
   */
  const hubRes = await ddb.send(new GetCommand({ TableName: TABLE, Key: key.hub(hubId) }));
  if (!(hubRes.Item as Hub | undefined)) {
    return fail('NOT_FOUND', `No such hub: ${hubId}`, { hubId });
  }

  const at = nowIso();
  const skuStr = makeSku(category, size);
  const dispatchable = condition !== 'WORN';
  const counter = dispatchable ? 'available' : 'recycle';

  try {
    await ddb.send(
      new TransactWriteCommand({
        TransactItems: [
          {
            // Upsert: a hub's first donation of a SKU creates the row. ADD on an
            // absent attribute starts from 0, and if_not_exists keeps the
            // descriptive fields stable on every later intake.
            Update: {
              TableName: TABLE,
              Key: key.hubStock(hubId, category, size),
              UpdateExpression:
                'SET #hubId = if_not_exists(#hubId, :hubId), ' +
                '#category = if_not_exists(#category, :category), ' +
                '#size = if_not_exists(#size, :size), ' +
                '#updatedAt = :at ' +
                `ADD #${counter} :qty, #version :one`,
              ExpressionAttributeNames: {
                '#hubId': 'hubId',
                '#category': 'category',
                '#size': 'size',
                '#updatedAt': 'updatedAt',
                [`#${counter}`]: counter,
                '#version': 'version',
              },
              ExpressionAttributeValues: {
                ':hubId': hubId,
                ':category': category,
                ':size': size,
                ':at': at,
                ':qty': qty,
                ':one': 1,
              },
            },
          },
          ledgerPut({
            hubId,
            type: dispatchable ? 'INTAKE' : 'INTAKE_RECYCLE',
            at,
            sku: skuStr,
            delta: qty,
            ...(actor ? { actor } : {}),
            reason: `condition=${condition}`,
          }),
        ],
      }),
    );
  } catch (err) {
    const e = err as { name?: string; message?: string };
    return fail('STALE_VERSION', `Intake failed: ${e.name ?? 'unknown'} — ${e.message ?? ''}`, {
      hubId,
      sku: skuStr,
    });
  }

  return ok({ hubId, sku: skuStr, condition, qty, counter, at, dispatchable });
};
