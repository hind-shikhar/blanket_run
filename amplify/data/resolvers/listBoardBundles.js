// §5 access pattern 3 — the board: everything claimable in the city.
// GSI1 PK = STATUS#<status>#<city>. A claimed bundle rewrites its GSI1PK in the
// claim transaction, so it leaves this partition within ~1s (W5.4).
// OWNER: Aaryaa (volunteer board). Scaffolded by Shikhar with the schema.
import { util } from '@aws-appsync/utils';
import * as ddb from '@aws-appsync/utils/dynamodb';

export function request(ctx) {
  const status = ctx.args.status ?? 'AVAILABLE';
  return ddb.query({
    index: 'GSI1',
    query: { GSI1PK: { eq: `STATUS#${status}#${ctx.args.city}` } },
    limit: 100,
  });
}

export function response(ctx) {
  if (ctx.error) util.error(ctx.error.message, ctx.error.type);
  return ctx.result.items;
}
