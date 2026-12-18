// §5 access pattern: hubs by city. Hub META rows carry GSI1PK=ORG#HUB#<city>,
// so listing hubs is a Query on a partition — there is not one Scan in the app.
// OWNER: Kinjal (reads under HUB#). Scaffolded by Shikhar with the schema.
import { util } from '@aws-appsync/utils';
import * as ddb from '@aws-appsync/utils/dynamodb';

export function request(ctx) {
  const city = ctx.args.city ?? 'DELHI_NCR';
  return ddb.query({
    index: 'GSI1',
    query: { GSI1PK: { eq: `ORG#HUB#${city}` } },
    limit: 50,
  });
}

export function response(ctx) {
  if (ctx.error) util.error(ctx.error.message, ctx.error.type);
  return ctx.result.items;
}
