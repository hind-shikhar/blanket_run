// §5 access pattern 2 — hub bundles.
// OWNER: Kinjal.
import { util } from '@aws-appsync/utils';
import * as ddb from '@aws-appsync/utils/dynamodb';

export function request(ctx) {
  return ddb.query({
    query: { PK: { eq: `HUB#${ctx.args.hubId}` }, SK: { beginsWith: 'BUNDLE#' } },
    limit: 100,
  });
}

export function response(ctx) {
  if (ctx.error) util.error(ctx.error.message, ctx.error.type);
  return ctx.result.items;
}
