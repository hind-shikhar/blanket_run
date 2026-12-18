// §5 access pattern 10 — hub ledger, time-ordered. v1 renders this as the
// activity feed; the replay-and-compare maths is [v2] (§3.4).
// OWNER: Kinjal.
import { util } from '@aws-appsync/utils';
import * as ddb from '@aws-appsync/utils/dynamodb';

export function request(ctx) {
  return ddb.query({
    query: { PK: { eq: `LEDGER#${ctx.args.hubId}` } },
    // Newest first for a feed; the replay in [v2] reads ascending instead.
    scanIndexForward: false,
    limit: ctx.args.limit ?? 50,
  });
}

export function response(ctx) {
  if (ctx.error) util.error(ctx.error.message, ctx.error.type);
  return ctx.result.items;
}
