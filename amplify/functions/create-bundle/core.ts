/**
 * amplify/functions/create-bundle/core.ts — W2 bundle building.
 *
 * Pure core with injected DynamoDBDocumentClient so tests run against MiniDdb
 * locally and the Lambda handler wires the real AWS client.
 *
 * Transaction (§5):
 *   - ADD available -qty, allocated +qty on each STOCK# row (condition available >= qty)
 *   - Put BUNDLE# with status = AVAILABLE, version = 0, GSI1PK = STATUS#AVAILABLE#<city>
 *   - Put BUNDLE_CREATED LEDGER# event per line item
 */

import {
  GetCommand,
  TransactWriteCommand,
  type DynamoDBDocumentClient,
} from '@aws-sdk/lib-dynamodb';
import { randomBytes, randomUUID } from 'node:crypto';
import {
  CATEGORIES,
  ERROR_MESSAGES,
  SIZES,
  gsi1,
  key,
  sku as makeSku,
  type Bundle,
  type Category,
  type ErrorCode,
  type ErrorContext,
  type Hub,
  type HubStock,
  type LineItem,
  type Size,
} from '@blanket-run/domain';

export interface CreateBundleInput {
  hubId: string;
  items: LineItem[] | string;
  actor?: string;
}

export interface MutationResponse {
  ok: boolean;
  data: string | null;
  error: { code: string; message: string; context: string | null } | null;
}

export interface CreateBundleDeps {
  ddb: DynamoDBDocumentClient;
  table: string;
  now?: () => Date;
  newBundleId?: () => string;
  newBundleCode?: () => string;
  newEventId?: () => string;
}

export function makeCreateBundleCore({
  ddb,
  table,
  now = () => new Date(),
  newBundleId = () => `b-${randomUUID().slice(0, 8)}`,
  newBundleCode = () => `B-${randomBytes(2).toString('hex').toUpperCase().slice(0, 3)}`,
  newEventId = () => `E-${randomUUID().slice(0, 8)}`,
}: CreateBundleDeps) {
  async function createBundle(input: CreateBundleInput): Promise<MutationResponse> {
    if (!input.hubId?.trim()) {
      return failResponse('STALE_VERSION', 'Hub ID is required.');
    }

    const parsed = normaliseItems(input.items);
    if (parsed.length === 0) {
      return failResponse('INSUFFICIENT_STOCK', 'Select at least one line item for the bundle.', {
        requestedQty: 0,
      });
    }

    const merged = mergeBySku(parsed);
    if (!merged.ok) {
      return failResponse('INSUFFICIENT_STOCK', merged.message, { requestedQty: 0 });
    }
    const items = merged.items;

    const hubRes = await ddb.send(
      new GetCommand({ TableName: table, Key: key.hub(input.hubId) }),
    );
    const hub = hubRes.Item as Hub | undefined;
    if (!hub) {
      return failResponse('STALE_VERSION', `Hub "${input.hubId}" does not exist.`, {
        hubId: input.hubId,
      });
    }

    const iso = now().toISOString();
    const bundleId = newBundleId();
    const code = newBundleCode();
    const totalQty = items.reduce((sum, item) => sum + item.qty, 0);
    const actor = input.actor?.trim() || `hub:${input.hubId}`;
    const primaryCategory = items[0]!.category;

    const bundle: Bundle = {
      bundleId,
      hubId: input.hubId,
      city: hub.city,
      code,
      items,
      totalQty,
      status: 'AVAILABLE',
      version: 0,
      createdAt: iso,
      updatedAt: iso,
    };

    const stockUpdates = items.map((item) => ({
      Update: {
        TableName: table,
        Key: key.hubStock(input.hubId, item.category, item.size),
        UpdateExpression: 'ADD #available :negQty, #allocated :qty, #version :one',
        ConditionExpression: '#available >= :qty',
        ExpressionAttributeNames: {
          '#available': 'available',
          '#allocated': 'allocated',
          '#version': 'version',
        },
        ExpressionAttributeValues: {
          ':negQty': -item.qty,
          ':qty': item.qty,
          ':one': 1,
        },
      },
    }));

    const bundlePut = {
      Put: {
        TableName: table,
        Item: {
          ...key.bundle(input.hubId, bundleId),
          ...gsi1.bundle('AVAILABLE', hub.city, primaryCategory, iso),
          ...bundle,
        },
        ConditionExpression: 'attribute_not_exists(PK)',
      },
    };

    const ledgerPuts = items.map((item) => {
      const eventId = newEventId();
      return {
        Put: {
          TableName: table,
          Item: {
            ...key.ledger(input.hubId, iso, eventId),
            eventId,
            type: 'BUNDLE_CREATED',
            hubId: input.hubId,
            sku: makeSku(item.category, item.size),
            delta: item.qty,
            actor,
            bundleId,
            at: iso,
            reason: `Packed into ${code}`,
          },
        },
      };
    });

    try {
      await ddb.send(
        new TransactWriteCommand({
          TransactItems: [...stockUpdates, bundlePut, ...ledgerPuts],
        }),
      );
    } catch (err) {
      if ((err as { name?: string }).name === 'TransactionCanceledException') {
        const reasons =
          (err as { CancellationReasons?: Array<{ Code?: string }> }).CancellationReasons ?? [];
        const failedIdx = reasons.findIndex(
          (r, idx) => idx < items.length && r.Code === 'ConditionalCheckFailed',
        );

        if (failedIdx >= 0) {
          const failedItem = items[failedIdx]!;
          const stockRes = await ddb.send(
            new GetCommand({
              TableName: table,
              Key: key.hubStock(input.hubId, failedItem.category, failedItem.size),
            }),
          );
          const actual = (stockRes.Item as HubStock | undefined)?.available ?? 0;
          const skuStr = makeSku(failedItem.category, failedItem.size);

          return failResponse(
            'INSUFFICIENT_STOCK',
            `Only ${actual} available for ${skuStr} (requested ${failedItem.qty}).`,
            {
              hubId: input.hubId,
              sku: skuStr,
              requestedQty: failedItem.qty,
              availableQty: actual,
            },
          );
        }

        return failResponse('STALE_VERSION', 'Could not create bundle; please retry.');
      }
      throw err;
    }

    return { ok: true, data: JSON.stringify(bundle), error: null };
  }

  return { createBundle };
}

function normaliseItems(raw: unknown): LineItem[] {
  if (!raw) return [];
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw) as unknown;
      return Array.isArray(parsed) ? (parsed as LineItem[]) : [];
    } catch {
      return [];
    }
  }
  return Array.isArray(raw) ? (raw as LineItem[]) : [];
}

function mergeBySku(
  rawItems: readonly LineItem[],
): { ok: true; items: LineItem[] } | { ok: false; message: string } {
  const bySku = new Map<string, LineItem>();

  for (const item of rawItems) {
    if (!(CATEGORIES as readonly string[]).includes(item.category)) {
      return { ok: false, message: `Invalid category "${String(item.category)}".` };
    }
    if (!(SIZES as readonly string[]).includes(item.size)) {
      return { ok: false, message: `Invalid size "${String(item.size)}".` };
    }
    if (!Number.isInteger(item.qty) || item.qty <= 0) {
      return { ok: false, message: 'Each bundle line item must have a positive integer quantity.' };
    }

    const k = makeSku(item.category, item.size);
    const existing = bySku.get(k);
    if (existing) {
      existing.qty += item.qty;
    } else {
      bySku.set(k, {
        category: item.category as Category,
        size: item.size as Size,
        qty: item.qty,
      });
    }
  }

  return { ok: true, items: [...bySku.values()] };
}

function failResponse(
  code: ErrorCode,
  message?: string,
  context?: ErrorContext,
): MutationResponse {
  return {
    ok: false,
    data: null,
    error: {
      code,
      message: message ?? ERROR_MESSAGES[code],
      context: JSON.stringify(context ?? {}),
    },
  };
}
