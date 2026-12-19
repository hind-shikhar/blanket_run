import { defineBackend } from '@aws-amplify/backend';
import {
  AttributeType,
  BillingMode,
  ProjectionType,
  Table,
  TableEncryption,
} from 'aws-cdk-lib/aws-dynamodb';
import { RemovalPolicy } from 'aws-cdk-lib';
import { auth } from './auth/resource.js';
import { data } from './data/resource.js';
import { claimBundle } from './functions/claim-bundle/resource.js';
import { createDonationIntake } from './functions/donation-intake/resource.js';
import { createBundle } from './functions/create-bundle/resource.js';
import { splitBundle } from './functions/split-bundle/resource.js';
import { createRequest } from './functions/create-request/resource.js';
import { amendRequest } from './functions/amend-request/resource.js';
import { confirmDelivery } from './functions/confirm-delivery/resource.js';
import { startRun } from './functions/start-run/resource.js';

/**
 * amplify/backend.ts — OWNER: Shikhar. Nobody else edits this file (§8).
 */
const backend = defineBackend({
  auth,
  data,
  claimBundle,
  createDonationIntake,
  createBundle,
  splitBundle,
  createRequest,
  amendRequest,
  confirmDelivery,
  startRun,
});

/**
 * No guest identities.
 *
 * Every operation in data/resource.ts is `allow.authenticated()` over the user
 * pool, so the unauthenticated role was never reachable from this app — it was
 * simply the Amplify default, handing anonymous callers temporary AWS
 * credentials that nothing here needs. `defineAuth` in this version of
 * @aws-amplify/backend has no option for it, so it is set on the CFN resource.
 */
backend.auth.resources.cfnResources.cfnIdentityPool.allowUnauthenticatedIdentities = false;

// ─────────────────────────────────────────────────────────────────────────────
// The single table (§5). Built in CDK, not with a.model(), because a.model()
// creates ONE TABLE PER MODEL and §5 is one table with exactly one GSI.
// ─────────────────────────────────────────────────────────────────────────────

const stack = backend.createStack('BlanketRunData');

/**
 * ★ THE SINGLE MOST IMPORTANT BLOCK IN THE BACKEND FOR STAYING AT $0 (§5, §16).
 *
 * Amplify Gen 2 defaults tables to ON-DEMAND, which is outside the always-free
 * allowance. The free allowance is 25 WCU / 25 RCU *provisioned*, and it is
 * SHARED across the base table AND its indexes:
 *
 *     base table   15 WCU / 15 RCU
 *     GSI1         10 WCU / 10 RCU
 *     ─────────────────────────────
 *     total        25 WCU / 25 RCU   ← exactly the allowance, not a byte more
 *
 * A claimBundle transaction costs ~10 WCU (5 items x 2, transactional writes
 * are double) plus ~2 WCU of GSI1 propagation. So ~1 sustained claim/second,
 * with burst credit absorbing spikes. scripts/race.ts reports throttles
 * SEPARATELY from condition failures so a result is never ambiguous.
 *
 * Escape hatch if throttling ever interferes with correctness testing: flip
 * billingMode to PAY_PER_REQUEST. One line, cents against the signup credit,
 * and a late decision — not a Day 1 one.
 */
const tableName = process.env.BLANKET_RUN_TABLE_NAME ?? 'BlanketRun';

const table = new Table(stack, 'BlanketRunTable', {
  tableName,
  partitionKey: { name: 'PK', type: AttributeType.STRING },
  sortKey: { name: 'SK', type: AttributeType.STRING },
  billingMode: BillingMode.PROVISIONED,
  readCapacity: 15,
  writeCapacity: 15,
  // Garbage-collects IDEM# rows after 24h (and [v2] HOLD# rows). Never used
  // for business logic — §3.2: TTL's 48h best-effort window cannot be trusted
  // with correctness.
  timeToLiveAttribute: 'ttl',
  encryption: TableEncryption.AWS_MANAGED,
  // No point-in-time recovery, no DynamoDB Streams: PITR is billable and
  // nothing consumes streams (§4, "deliberately absent").
  removalPolicy: RemovalPolicy.DESTROY,
});

/**
 * GSI1 — the board. ONE index, not three (§5).
 *
 * PK = STATUS#<status>#<city>, plus ORG#HUB#<city> / ORG#SHELTER#<city> for the
 * directory rows. SK is a generic string whose meaning depends on the entity:
 * <category>#<updatedAt> for bundles, <priority>#<neededBy> for requests.
 * DynamoDB indexes are schemaless, so one index serves both, and only items
 * that SET GSI1PK are projected into it.
 */
table.addGlobalSecondaryIndex({
  indexName: 'GSI1',
  partitionKey: { name: 'GSI1PK', type: AttributeType.STRING },
  sortKey: { name: 'GSI1SK', type: AttributeType.STRING },
  projectionType: ProjectionType.ALL,
  readCapacity: 10,
  writeCapacity: 10,
});

// ─── Wire the table to AppSync's JS resolvers ────────────────────────────────
// The name must match the `dataSource` string in amplify/data/resource.ts.
backend.data.addDynamoDbDataSource('BlanketRunTableDataSource', table);

// ─── Wire the table to every Lambda ──────────────────────────────────────────
const functions = [
  backend.claimBundle,
  backend.createDonationIntake,
  backend.createBundle,
  backend.splitBundle,
  backend.createRequest,
  backend.amendRequest,
  backend.confirmDelivery,
  backend.startRun,
];

for (const fn of functions) {
  table.grantReadWriteData(fn.resources.lambda);
  fn.addEnvironment('BLANKET_RUN_TABLE', table.tableName);
}

// Surfaced in amplify_outputs.json so scripts/race.ts and scripts/seed.ts can
// find the table without a hardcoded name.
backend.addOutput({
  custom: {
    blanketRunTableName: table.tableName,
    blanketRunTableArn: table.tableArn,
    // Every function name, not just claimBundle: scripts/golden-path.ts drives
    // the whole chain by direct invoke, and the team needs the names to tail
    // logs without digging through the CloudFormation console.
    claimBundleFunctionName: backend.claimBundle.resources.lambda.functionName,
    createDonationIntakeFunctionName: backend.createDonationIntake.resources.lambda.functionName,
    createBundleFunctionName: backend.createBundle.resources.lambda.functionName,
    splitBundleFunctionName: backend.splitBundle.resources.lambda.functionName,
    createRequestFunctionName: backend.createRequest.resources.lambda.functionName,
    amendRequestFunctionName: backend.amendRequest.resources.lambda.functionName,
    confirmDeliveryFunctionName: backend.confirmDelivery.resources.lambda.functionName,
    startRunFunctionName: backend.startRun.resources.lambda.functionName,
    region: stack.region,
  },
});
