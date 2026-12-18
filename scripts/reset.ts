/**
 * scripts/reset.ts — OWNER: Kinjal. "One command back to a known state" (§8).
 *
 * §13 definition of done, item 4: reset -> run the flow -> the §5 stock
 * invariant still holds.
 *
 * This Scans. §5 says there is not one Scan IN THE APPLICATION — a developer
 * reset script is not the application, it runs a handful of times a day, and
 * the alternative (tracking every key ever written) is worse. Nothing here
 * ships to a user.
 */
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient, ScanCommand, BatchWriteCommand } from '@aws-sdk/lib-dynamodb';
import { readOutputs } from './lib/table.js';

async function main() {
  const { blanketRunTableName: table, region } = readOutputs();
  const ddb = DynamoDBDocumentClient.from(new DynamoDBClient({ region }));

  let deleted = 0;
  let ExclusiveStartKey: Record<string, unknown> | undefined;

  do {
    const page = await ddb.send(
      new ScanCommand({ TableName: table, ProjectionExpression: 'PK, SK', ExclusiveStartKey }),
    );
    const keys = (page.Items ?? []) as Array<{ PK: string; SK: string }>;

    for (let i = 0; i < keys.length; i += 25) {
      await ddb.send(
        new BatchWriteCommand({
          RequestItems: { [table]: keys.slice(i, i + 25).map((Key) => ({ DeleteRequest: { Key } })) },
        }),
      );
      deleted += Math.min(25, keys.length - i);
    }

    ExclusiveStartKey = page.LastEvaluatedKey;
  } while (ExclusiveStartKey);

  console.log(`deleted ${deleted} items from ${table}. Run \`npm run seed\` next.`);
}

main().catch((e) => {
  console.error((e as Error).message);
  process.exit(1);
});
