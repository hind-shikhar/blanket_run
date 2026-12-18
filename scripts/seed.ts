/**
 * scripts/seed.ts — OWNER: Kinjal (§9 shared duties: "Seed data realism +
 * reset.ts"). Scaffolded by Shikhar so --mode=lambda has something to race on.
 *
 *   npm run seed                      # every slice
 *   npm run seed -- --only=contention # just the race fixtures
 */
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient, BatchWriteCommand } from '@aws-sdk/lib-dynamodb';
import { load } from '../packages/fixtures/src/index.js';
import { readOutputs } from './lib/table.js';

const only = process.argv
  .find((a) => a.startsWith('--only='))
  ?.split('=')[1]
  ?.split(',')
  .filter(Boolean);

async function main() {
  const { blanketRunTableName: table, region } = readOutputs();
  const ddb = DynamoDBDocumentClient.from(new DynamoDBClient({ region }), {
    marshallOptions: { removeUndefinedValues: true },
  });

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
