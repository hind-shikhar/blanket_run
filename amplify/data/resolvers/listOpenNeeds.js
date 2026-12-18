// §5 access pattern 6 — all open needs in the city, sorted by GSI1SK
// (<priority>#<neededBy>), so CRITICAL surfaces first. Distance filtering
// happens in matchList's Lambda, not here.
// OWNER: Parth.
import { util } from '@aws-appsync/utils';
import * as ddb from '@aws-appsync/utils/dynamodb';

export function request(ctx) {
  return ddb.query({
    index: 'GSI1',
    query: { GSI1PK: { eq: `STATUS#OPEN#${ctx.args.city}` } },
    limit: 100,
  });
}

export function response(ctx) {
  if (ctx.error) util.error(ctx.error.message, ctx.error.type);
  return ctx.result.items;
}
