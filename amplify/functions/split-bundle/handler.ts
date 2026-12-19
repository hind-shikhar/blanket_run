/**
 * amplify/functions/split-bundle/handler.ts — OWNER: Kinjal, W2b.
 *
 * "This shelter needs 10 and the bundle is 25" was, until now, a dead end: the
 * board said so politely and offered no way forward. splitBundle is the way
 * forward. It carves the 10 off into its own bundle, leaves 15 on the original,
 * and both stay on the board.
 *
 * The rules live in ./transaction.ts, which is pure and unit-tested. This file
 * does the three things a handler is for: read what the transaction needs,
 * run it, and turn a cancellation into a typed error a human can act on.
 */

import { TransactWriteCommand, GetCommand } from '@aws-sdk/lib-dynamodb';
import { key, type Bundle } from '@blanket-run/domain';
import { randomUUID } from 'node:crypto';
import type { Schema } from '../../data/resource.js';
import { ddb, TABLE, ok, fail, parseLineItems, nowIso } from '../shared/lambda-util.js';
import { splitLines, buildSplitTransaction, mapSplitCancellation } from './transaction.js';

/**
 * The same base32 alphabet create-bundle uses — no I/O/0/1, because the code is
 * read aloud at a hub gate at 6am. Duplicated rather than shared: §9 gives this
 * file to Kinjal, and a shared helper in lambda-util would be a fourth owner of
 * a string nobody should need to change.
 */
const ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
const humanCode = () => {
  const n = randomUUID().replace(/-/g, '');
  let out = '';
  for (let i = 0; i < 3; i++) {
    out += ALPHABET[parseInt(n.slice(i * 2, i * 2 + 2), 16) % ALPHABET.length];
  }
  return `B-${out}`;
};

export const handler: Schema['splitBundle']['functionHandler'] = async (event) => {
  const { bundleId, hubId, items: rawItems, actor } = event.arguments;

  const take = parseLineItems(rawItems);
  if (typeof take === 'string') return fail('VALIDATION', take);

  const res = await ddb.send(
    new GetCommand({ TableName: TABLE, Key: key.bundle(hubId, bundleId) }),
  );
  const bundle = res.Item as (Bundle & { items?: unknown }) | undefined;
  if (!bundle) {
    return fail('NOT_FOUND', `No such bundle at this hub: ${bundleId}`, { bundleId, hubId });
  }

  // Refuse early and in words. The transaction would also refuse — item [0]
  // conditions on status — but "another volunteer claimed this 30 seconds ago"
  // is a better thing to read than a cancellation mapped to the same code.
  if (bundle.status !== 'AVAILABLE') {
    return fail(
      'ALREADY_CLAIMED',
      `${bundleId} is ${String(bundle.status).toLowerCase()}, so it can no longer be split.`,
      { bundleId, hubId, status: bundle.status, claimedBy: bundle.claimedBy ?? null },
    );
  }

  const original = parseLineItems(bundle.items);
  if (typeof original === 'string') {
    return fail('VALIDATION', `Stored bundle is unreadable: ${original}`, { bundleId });
  }

  const plan = splitLines(original, take);
  if (typeof plan === 'string') return fail('VALIDATION', plan, { bundleId, hubId });

  const at = nowIso();
  const newBundleId = humanCode();

  try {
    await ddb.send(
      new TransactWriteCommand(
        buildSplitTransaction({
          hubId,
          city: bundle.city,
          bundleId,
          expectedVersion: bundle.version ?? 0,
          newBundleId,
          plan,
          ...(actor ? { actor } : {}),
          eventId: randomUUID(),
          now: at,
          tableName: TABLE,
          originalCreatedAt: bundle.createdAt ?? at,
        }),
      ),
    );
  } catch (err) {
    const e = err as { name?: string; CancellationReasons?: Array<{ Code?: string }> };
    if (e.name !== 'TransactionCanceledException') {
      return fail('STALE_VERSION', `Split failed: ${e.name ?? 'unknown'}`, { bundleId });
    }

    const { index, code } = mapSplitCancellation(e.CancellationReasons);

    if (code === 'RUN_ALREADY_EXISTS') {
      return fail('RUN_ALREADY_EXISTS', 'Bundle code collided — retry.', { bundleId: newBundleId });
    }
    if (code === 'ALREADY_CLAIMED') {
      // Read it back so the message names what actually happened: claimed by
      // someone, or split by another manager a moment ago. Both land here,
      // and they are not the same news.
      const now = await ddb.send(
        new GetCommand({ TableName: TABLE, Key: key.bundle(hubId, bundleId) }),
      );
      const b = now.Item as Bundle | undefined;
      if (b && b.status !== 'AVAILABLE') {
        return fail(
          'ALREADY_CLAIMED',
          `${bundleId} was ${String(b.status).toLowerCase()} while you were deciding.`,
          { bundleId, status: b.status, claimedBy: b.claimedBy ?? null, claimedAt: b.claimedAt ?? null },
        );
      }
      return fail(
        'STALE_VERSION',
        `${bundleId} changed while you were deciding — reload the board and split again.`,
        { bundleId, currentVersion: b?.version ?? null },
      );
    }
    return fail(code, `Split failed at item ${index}.`, { bundleId });
  }

  return ok({
    bundleId,
    hubId,
    newBundleId,
    taken: plan.taken,
    takenQty: plan.takenQty,
    remainder: plan.remainder,
    remainderQty: plan.remainderQty,
    at,
  });
};
