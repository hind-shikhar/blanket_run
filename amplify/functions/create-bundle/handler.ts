/**
 * amplify/functions/create-bundle/handler.ts — W2 bundle building.
 *
 * Thin Lambda boundary: builds DynamoDBDocumentClient, reads BLANKET_RUN_TABLE,
 * and delegates to core.ts.
 */

import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient } from '@aws-sdk/lib-dynamodb';
import { TABLE_ENV } from '@blanket-run/domain';
import type { Schema } from '../../data/resource.js';
import { makeCreateBundleCore } from './core.js';

const ddb = DynamoDBDocumentClient.from(new DynamoDBClient({}), {
  marshallOptions: { removeUndefinedValues: true },
});

const core = makeCreateBundleCore({
  ddb,
  table: process.env[TABLE_ENV] as string,
});

export const handler: Schema['createBundle']['functionHandler'] = async (event) =>
  core.createBundle({
    hubId: event.arguments.hubId,
    items: event.arguments.items as string,
    actor: event.arguments.actor ?? undefined,
  });
