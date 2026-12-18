/**
 * amplify/functions/claim-bundle/idempotency.ts — OWNER: Shikhar (§9 item 3).
 *
 * §2.6: volunteers are on two bars of signal in a basement. Retries must not
 * double-decrement. v1 enforces this on claimBundle — the only mutation where a
 * retry can cost real stock.
 *
 * Three-state gate, because a naive "PutItem if not exists, else return the
 * stored response" has a window where the row exists but the response does not:
 *
 *   absent      -> claim the key (IN_PROGRESS), run the work
 *   IN_PROGRESS -> a retry overlapped the original; say so, do NOT re-run
 *   DONE        -> return the stored response verbatim, touch nothing
 *
 * On an unexpected throw the row is released, so a genuine retry can proceed.
 * A typed failure (ALREADY_CLAIMED and friends) is stored like any other
 * result: replaying the same key must give the same answer, win or lose.
 */

import {
  DynamoDBDocumentClient,
  PutCommand,
  GetCommand,
  UpdateCommand,
  DeleteCommand,
} from '@aws-sdk/lib-dynamodb';
import { key } from '@blanket-run/domain';
import type { Result } from '@blanket-run/domain';

/** §5: IDEM# rows carry a 24h ttl so the table never grows on retries alone. */
const TTL_SECONDS = 24 * 60 * 60;

export interface IdempotencyOutcome<T> {
  result: Result<T>;
  replayed: boolean;
}

export async function withIdempotency<T>(
  ddb: DynamoDBDocumentClient,
  tableName: string,
  idempotencyKey: string,
  work: () => Promise<Result<T>>,
): Promise<IdempotencyOutcome<T>> {
  const k = key.idempotency(idempotencyKey);
  const now = Math.floor(Date.now() / 1000);

  // ── Step 0 (§3.1): claim the key. ──────────────────────────────────────
  try {
    await ddb.send(
      new PutCommand({
        TableName: tableName,
        Item: { ...k, state: 'IN_PROGRESS', startedAt: new Date().toISOString(), ttl: now + TTL_SECONDS },
        ConditionExpression: 'attribute_not_exists(PK)',
      }),
    );
  } catch (err: unknown) {
    if (!isConditionalCheckFailed(err)) throw err;

    const existing = await ddb.send(new GetCommand({ TableName: tableName, Key: k, ConsistentRead: true }));
    const row = existing.Item;

    if (row?.state === 'DONE' && row.response) {
      return { result: row.response as Result<T>, replayed: true };
    }

    // Still in flight. Returning a typed code beats either double-executing
    // or blocking a Lambda on a poll loop.
    return {
      result: {
        ok: false,
        error: {
          code: 'IDEMPOTENT_REPLAY',
          message: 'This claim is already being processed. Give it a moment.',
          context: { idempotencyKey },
        },
      },
      replayed: true,
    };
  }

  // ── The key is ours. Run the work exactly once. ────────────────────────
  let result: Result<T>;
  try {
    result = await work();
  } catch (err) {
    // Release the key so a real retry is not permanently poisoned by a
    // transient fault (a throttle, a cold DNS lookup).
    await ddb
      .send(new DeleteCommand({ TableName: tableName, Key: k }))
      .catch(() => undefined);
    throw err;
  }

  await ddb.send(
    new UpdateCommand({
      TableName: tableName,
      Key: k,
      UpdateExpression: 'SET #state = :done, #response = :r, #finishedAt = :now',
      ExpressionAttributeNames: {
        '#state': 'state',
        '#response': 'response',
        '#finishedAt': 'finishedAt',
      },
      ExpressionAttributeValues: {
        ':done': 'DONE',
        ':r': result,
        ':now': new Date().toISOString(),
      },
    }),
  );

  return { result, replayed: false };
}

export function isConditionalCheckFailed(err: unknown): boolean {
  const name = (err as { name?: string } | null)?.name;
  return name === 'ConditionalCheckFailedException';
}
