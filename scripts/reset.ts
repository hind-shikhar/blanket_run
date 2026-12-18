import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  loadFixtures,
  parseLoaderArgs,
  resolveTableName,
  type LoaderOptions,
} from '../packages/fixtures/index.ts';

async function clearTable(tableName: string, region: string): Promise<number> {
  let ddbPkg: typeof import('@aws-sdk/client-dynamodb');
  let docPkg: typeof import('@aws-sdk/lib-dynamodb');
  try {
    ddbPkg = await import('@aws-sdk/client-dynamodb');
    docPkg = await import('@aws-sdk/lib-dynamodb');
  } catch {
    throw new Error(
      'AWS SDK (@aws-sdk/client-dynamodb, @aws-sdk/lib-dynamodb) is not installed. Run with --dry-run or install dependencies first.'
    );
  }

  const client = new ddbPkg.DynamoDBClient({ region });
  const doc = docPkg.DynamoDBDocumentClient.from(client);

  let deleted = 0;
  let exclusiveStartKey: Record<string, unknown> | undefined;

  do {
    const scanRes = await doc.send(
      new docPkg.ScanCommand({
        TableName: tableName,
        ProjectionExpression: 'PK, SK',
        ExclusiveStartKey: exclusiveStartKey,
      })
    );

    const keys = (scanRes.Items ?? []) as Array<{ PK: string; SK: string }>;
    for (let i = 0; i < keys.length; i += 25) {
      const chunk = keys.slice(i, i + 25);
      let unprocessed = chunk.map((Key) => ({ DeleteRequest: { Key } }));
      let attempts = 0;

      while (unprocessed.length > 0 && attempts < 5) {
        const res = await doc.send(
          new docPkg.BatchWriteCommand({
            RequestItems: { [tableName]: unprocessed },
          })
        );
        const remaining = res.UnprocessedItems?.[tableName] ?? [];
        deleted += unprocessed.length - remaining.length;
        unprocessed = remaining as typeof unprocessed;
        attempts += 1;
        if (unprocessed.length > 0) {
          await new Promise((r) => setTimeout(r, 100 * 2 ** attempts));
        }
      }
    }

    exclusiveStartKey = scanRes.LastEvaluatedKey as
      | Record<string, unknown>
      | undefined;
  } while (exclusiveStartKey);

  return deleted;
}

export async function resetState(options: LoaderOptions): Promise<{
  deleted: number;
  written: number;
  itemCount: number;
  invariantOk: boolean;
}> {
  let deleted = 0;
  if (!options.dryRun) {
    const tableName = resolveTableName(options.tableName);
    if (!tableName) {
      throw new Error(
        'No DynamoDB table specified. Pass --table=<name>, set BLANKET_RUN_TABLE, provide amplify_outputs.json, or run with --dry-run.'
      );
    }
    deleted = await clearTable(tableName, options.region);
  }

  const res = await loadFixtures(options);
  return {
    deleted,
    written: res.writtenCount,
    itemCount: res.itemCount,
    invariantOk: res.invariantOk,
  };
}

const isCli =
  typeof process !== 'undefined' &&
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href;

if (isCli) {
  const opts = parseLoaderArgs(process.argv.slice(2));
  resetState(opts)
    .then((summary) => {
      console.log(
        `[reset] deleted=${summary.deleted} loadedItems=${summary.itemCount} written=${
          summary.written
        } invariant=${summary.invariantOk ? 'OK' : 'FAILED'}${
          opts.dryRun ? ' (dry-run)' : ''
        }`
      );
    })
    .catch((err) => {
      console.error(`[reset] ERROR: ${(err as Error).message}`);
      process.exitCode = 1;
    });
}
