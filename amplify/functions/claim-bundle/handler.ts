/**
 * amplify/functions/claim-bundle/handler.ts — OWNER: Shikhar.
 *
 * Thin. The Lambda boundary does three things: build the real client, read the
 * table name from the environment, and hand off to core.ts. Everything worth
 * testing lives in core.ts and transaction.ts, where no AWS account is needed.
 */

import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient } from '@aws-sdk/lib-dynamodb';
import type { Schema } from '../../data/resource.js';
import { makeClaimCore } from './core.js';

const ddb = DynamoDBDocumentClient.from(new DynamoDBClient({}), {
  marshallOptions: { removeUndefinedValues: true },
});

const core = makeClaimCore({ ddb, table: process.env.BLANKET_RUN_TABLE as string });

export const handler: Schema['claimBundle']['functionHandler'] = async (event) =>
  core.claimBundle({
    ...event.arguments,
    // AppSync models an optional argument as `string | null`; the domain
    // contract models it as `string | undefined`. Normalise at the boundary.
    volunteerName: event.arguments.volunteerName ?? undefined,
  });
