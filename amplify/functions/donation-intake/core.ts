/**
 * amplify/functions/donation-intake/core.ts — W1 donation intake.
 *
 * Pure core with injected DynamoDBDocumentClient so tests run against MiniDdb
 * locally and the Lambda handler wires the real AWS client.
 *
 * §2 rules:
 *  1. Never `SET available = x`. Only `ADD available :qty`.
 *  2. Write the INTAKE LEDGER# event in the same transaction.
 *  3. Only NEW | GOOD items enter dispatchable stock; WORN routes to recycling
 *     (recorded with delta: 0 so the §5 stock invariant remains exact).
 */

import {
  GetCommand,
  PutCommand,
  TransactWriteCommand,
  type DynamoDBDocumentClient,
} from '@aws-sdk/lib-dynamodb';
import { randomUUID } from 'node:crypto';
import {
  CATEGORIES,
  CONDITIONS,
  ERROR_MESSAGES,
  SIZES,
  key,
  sku as makeSku,
  type Category,
  type Condition,
  type ErrorCode,
  type ErrorContext,
  type Hub,
  type HubStock,
  type Size,
} from '@blanket-run/domain';

export interface DonationIntakeInput {
  hubId: string;
  category: string;
  size: string;
  condition: string;
  qty: number;
  actor?: string;
}

export interface DonationIntakeOutput {
  hubId: string;
  sku: string;
  condition: Condition;
  qty: number;
  recycled: boolean;
  eventId: string;
  at: string;
  stock: HubStock | null;
}

export interface MutationResponse {
  ok: boolean;
  data: string | null;
  error: { code: string; message: string; context: string | null } | null;
}

export interface IntakeDeps {
  ddb: DynamoDBDocumentClient;
  table: string;
  now?: () => Date;
  newEventId?: () => string;
}

export function makeDonationIntakeCore({
  ddb,
  table,
  now = () => new Date(),
  newEventId = () => `E-${randomUUID().slice(0, 8)}`,
}: IntakeDeps) {
  async function createDonationIntake(input: DonationIntakeInput): Promise<MutationResponse> {
    if (!input.hubId?.trim()) {
      return failResponse('STALE_VERSION', 'Hub ID is required.');
    }
    if (!(CATEGORIES as readonly string[]).includes(input.category)) {
      return failResponse('STALE_VERSION', `Invalid category "${input.category}".`);
    }
    if (!(SIZES as readonly string[]).includes(input.size)) {
      return failResponse('STALE_VERSION', `Invalid size "${input.size}".`);
    }
    if (!(CONDITIONS as readonly string[]).includes(input.condition)) {
      return failResponse('STALE_VERSION', `Invalid condition "${input.condition}".`);
    }
    if (!Number.isInteger(input.qty) || input.qty <= 0) {
      return failResponse('INSUFFICIENT_STOCK', 'Donation quantity must be a positive integer.', {
        requestedQty: input.qty,
      });
    }

    const hubRes = await ddb.send(
      new GetCommand({ TableName: table, Key: key.hub(input.hubId) }),
    );
    const hub = hubRes.Item as Hub | undefined;
    if (!hub) {
      return failResponse('STALE_VERSION', `Hub "${input.hubId}" does not exist.`, {
        hubId: input.hubId,
      });
    }

    const category = input.category as Category;
    const size = input.size as Size;
    const condition = input.condition as Condition;
    const stockSku = makeSku(category, size);
    const iso = now().toISOString();
    const eventId = newEventId();
    const actor = input.actor?.trim() || `hub:${input.hubId}`;

    // §5: WORN items route to recycling and never enter dispatchable stock.
    if (condition === 'WORN') {
      await ddb.send(
        new PutCommand({
          TableName: table,
          Item: {
            ...key.ledger(input.hubId, iso, eventId),
            eventId,
            type: 'INTAKE',
            hubId: input.hubId,
            sku: stockSku,
            delta: 0,
            actor,
            at: iso,
            reason: `WORN (${input.qty} units) routed to recycling`,
          },
        }),
      );

      const output: DonationIntakeOutput = {
        hubId: input.hubId,
        sku: stockSku,
        condition,
        qty: input.qty,
        recycled: true,
        eventId,
        at: iso,
        stock: null,
      };
      return { ok: true, data: JSON.stringify(output), error: null };
    }

    await ddb.send(
      new TransactWriteCommand({
        TransactItems: [
          {
            Update: {
              TableName: table,
              Key: key.hubStock(input.hubId, category, size),
              UpdateExpression:
                'SET #hubId = :hubId, #category = :category, #size = :size ' +
                'ADD #available :qty, #allocated :zero, #committed :zero, #version :one',
              ExpressionAttributeNames: {
                '#hubId': 'hubId',
                '#category': 'category',
                '#size': 'size',
                '#available': 'available',
                '#allocated': 'allocated',
                '#committed': 'committed',
                '#version': 'version',
              },
              ExpressionAttributeValues: {
                ':hubId': input.hubId,
                ':category': category,
                ':size': size,
                ':qty': input.qty,
                ':zero': 0,
                ':one': 1,
              },
            },
          },
          {
            Put: {
              TableName: table,
              Item: {
                ...key.ledger(input.hubId, iso, eventId),
                eventId,
                type: 'INTAKE',
                hubId: input.hubId,
                sku: stockSku,
                delta: input.qty,
                actor,
                at: iso,
                reason: `Donation intake (${condition})`,
              },
            },
          },
        ],
      }),
    );

    const stockRes = await ddb.send(
      new GetCommand({ TableName: table, Key: key.hubStock(input.hubId, category, size) }),
    );

    const output: DonationIntakeOutput = {
      hubId: input.hubId,
      sku: stockSku,
      condition,
      qty: input.qty,
      recycled: false,
      eventId,
      at: iso,
      stock: (stockRes.Item as HubStock | undefined) ?? null,
    };

    return { ok: true, data: JSON.stringify(output), error: null };
  }

  return { createDonationIntake };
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
