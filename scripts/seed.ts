/**
 * scripts/seed.ts — OWNER: Kinjal (§9 shared duties: "Seed data realism +
 * reset.ts"). Scaffolded by Shikhar so --mode=lambda has something to race on.
 *
 *   npm run seed                      # every slice
 *   npm run seed -- --only=contention # just the race fixtures
 *   npm run seed -- --keep-claims    # leave IDEM#/RUN# history in place
 */
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import {
  DynamoDBDocumentClient,
  BatchWriteCommand,
  ScanCommand,
} from '@aws-sdk/lib-dynamodb';
import { load } from '../packages/fixtures/src/index.js';
import { readOutputs } from './lib/table.js';

const only = process.argv
  .find((a) => a.startsWith('--only='))
  ?.split('=')[1]
  ?.split(',')
  .filter(Boolean);

const keepClaims = process.argv.includes('--keep-claims');

/**
 * Forget every claim that was ever made against the fixtures, before putting
 * the fixtures back.
 *
 * A seed rewinds a bundle to AVAILABLE. Two kinds of row remember otherwise,
 * and BOTH have to go, because clearing one without the other just moves the
 * contradiction:
 *
 *   IDEM#  the replay gate. Its key is derived from
 *          volunteer + bundle + request + request version, so after a reseed
 *          the same tap matches again and the gate replays the old success
 *          WITHOUT touching the table: the volunteer is told "Claimed — it is
 *          yours" while the bundle sits on everyone's board, still available.
 *
 *   RUN#   the run itself. `runId` is derived from the idempotency key, so a
 *          surviving run collides with transaction item [3] and the claim
 *          comes back as RUN_ALREADY_EXISTS — the backstop firing correctly
 *          at a volunteer who has, as far as the board is concerned, never
 *          claimed anything.
 *
 * Neither is a bug in the claim; both are the seed restoring half a world.
 * `--keep-claims` opts out, for when you WANT to prove a replay against a run
 * that really did happen. The fixtures' own IDEM# and RUN# rows are written
 * back immediately after, because they are seeded data too.
 */
async function forgetClaims(
  ddb: DynamoDBDocumentClient,
  table: string,
): Promise<{ idem: number; runs: number }> {
  const keys: Array<{ PK: string; SK: string }> = [];
  let ExclusiveStartKey: Record<string, unknown> | undefined;

  do {
    const page = await ddb.send(
      new ScanCommand({
        TableName: table,
        ProjectionExpression: 'PK, SK',
        FilterExpression: 'begins_with(PK, :idem) OR begins_with(SK, :run)',
        ExpressionAttributeValues: { ':idem': 'IDEM#', ':run': 'RUN#' },
        ExclusiveStartKey,
      }),
    );
    keys.push(...((page.Items ?? []) as Array<{ PK: string; SK: string }>));
    ExclusiveStartKey = page.LastEvaluatedKey;
  } while (ExclusiveStartKey);

  for (let i = 0; i < keys.length; i += 25) {
    await ddb.send(
      new BatchWriteCommand({
        RequestItems: {
          [table]: keys.slice(i, i + 25).map((Key) => ({ DeleteRequest: { Key } })),
        },
      }),
    );
  }

  return {
    idem: keys.filter((k) => k.PK.startsWith('IDEM#')).length,
    runs: keys.filter((k) => k.SK.startsWith('RUN#')).length,
  };
}

async function main() {
  const { blanketRunTableName: table, region } = readOutputs();
  const ddb = DynamoDBDocumentClient.from(new DynamoDBClient({ region }), {
    marshallOptions: { removeUndefinedValues: true },
  });

  if (!keepClaims) {
    const { idem, runs } = await forgetClaims(ddb, table);
    console.log(
      `forgot ${idem} IDEM# replay row(s) and ${runs} RUN# row(s) — ` +
        'they describe a world the seed is about to undo',
    );
  }

  const items = load(only);
  console.log(`seeding ${items.length} items into ${table} (${region})${only ? ` [${only.join(', ')}]` : ''}`);

  for (let i = 0; i < items.length; i += 25) {
    const chunk = items.slice(i, i + 25);
    await ddb.send(
      new BatchWriteCommand({ RequestItems: { [table]: chunk.map((Item) => ({ PutRequest: { Item } })) } }),
    );
    process.stdout.write('.');
  }
  console.log('\ndone');
}

main().catch((e) => {
  console.error((e as Error).message);
  process.exit(1);
});
