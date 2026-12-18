// §5 access pattern 5 — a shelter's own requests.
// OWNER: Parth.
import { util } from '@aws-appsync/utils';
import * as ddb from '@aws-appsync/utils/dynamodb';

export function request(ctx) {
  return ddb.query({
    query: { PK: { eq: `SHELTER#${ctx.args.shelterId}` }, SK: { beginsWith: 'REQ#' } },
    limit: 100,
  });
}

export function response(ctx) {
  if (ctx.error) util.error(ctx.error.message, ctx.error.type);
  return ctx.result.items;
}
