/**
 * amplify/functions/donation-intake/handler.ts — W1 donation intake.
 *
 * Thin Lambda boundary: builds DynamoDBDocumentClient, reads BLANKET_RUN_TABLE,
 * and delegates to core.ts.
 */

import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient } from '@aws-sdk/lib-dynamodb';
import { TABLE_ENV } from '@blanket-run/domain';
import type { Schema } from '../../data/resource.js';
import { makeDonationIntakeCore } from './core.js';

const ddb = DynamoDBDocumentClient.from(new DynamoDBClient({}), {
  marshallOptions: { removeUndefinedValues: true },
});

const core = makeDonationIntakeCore({
  ddb,
  table: process.env[TABLE_ENV] as string,
});

export const handler: Schema['createDonationIntake']['functionHandler'] = async (event) =>
  core.createDonationIntake({
    hubId: event.arguments.hubId,
    category: event.arguments.category,
    size: event.arguments.size,
    condition: event.arguments.condition,
    qty: event.arguments.qty,
    actor: event.arguments.actor ?? undefined,
  });
