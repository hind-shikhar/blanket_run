// §5 access patterns 7-9 — a volunteer's runs. Stops are EMBEDDED in the run
// item, so the detail view needs no second read and no runId index.
// OWNER: Aaryaa.
import { util } from '@aws-appsync/utils';
import * as ddb from '@aws-appsync/utils/dynamodb';

export function request(ctx) {
  const prefix = ctx.args.status ? `RUN#${ctx.args.status}#` : 'RUN#';
  return ddb.query({
    query: { PK: { eq: `VOL#${ctx.args.volunteerId}` }, SK: { beginsWith: prefix } },
    limit: 50,
  });
}

export function response(ctx) {
  if (ctx.error) util.error(ctx.error.message, ctx.error.type);
  return ctx.result.items;
}
