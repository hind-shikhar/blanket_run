import { a, defineData, type ClientSchema } from '@aws-amplify/backend';
import { claimBundle } from '../functions/claim-bundle/resource.js';
import { createDonationIntake } from '../functions/donation-intake/resource.js';
import { createBundle } from '../functions/create-bundle/resource.js';
import { splitBundle } from '../functions/split-bundle/resource.js';
import { createRequest } from '../functions/create-request/resource.js';
import { amendRequest } from '../functions/amend-request/resource.js';
import { confirmDelivery } from '../functions/confirm-delivery/resource.js';
import { startRun } from '../functions/start-run/resource.js';

/**
 * amplify/data/resource.ts — OWNER: Shikhar. THE SCHEMA IS FROZEN (§12 risk row).
 *
 * After the night of 17 Dec, any change is announced in the group and paired
 * with a packages/domain/types.ts change FIRST — types.ts is the contract, so a
 * break shows up as a compile error, not a runtime mystery.
 *
 * NOTE ON a.model(): there is none, deliberately. a.model() creates one
 * DynamoDB table per model; §5 is a SINGLE table with one GSI, and the 25 WCU
 * always-free allowance is shared across the table and its index. The table is
 * built in CDK in backend.ts and attached here as a data source.
 *
 * Lists of line items travel as AWSJSON. packages/domain/types.ts is the real
 * contract (§8) — the schema conforms to it, not the other way round.
 */

const DDB = 'BlanketRunTableDataSource';

const schema = a.schema({
  // ── Entities (shapes mirror packages/domain/types.ts) ───────────────────
  Hub: a.customType({
    hubId: a.string().required(),
    name: a.string().required(),
    address: a.string(),
    city: a.string().required(),
    lat: a.float(),
    lng: a.float(),
    hours: a.string(),
    contact: a.string(),
    capacity: a.integer(),
  }),

  HubStock: a.customType({
    hubId: a.string().required(),
    category: a.string().required(),
    size: a.string().required(),
    available: a.integer().required(),
    allocated: a.integer().required(),
    committed: a.integer().required(),
    version: a.integer().required(),
  }),

  Bundle: a.customType({
    bundleId: a.string().required(),
    hubId: a.string().required(),
    city: a.string().required(),
    code: a.string().required(),
    items: a.json().required(),
    totalQty: a.integer().required(),
    status: a.string().required(),
    version: a.integer().required(),
    createdAt: a.string(),
    updatedAt: a.string(),
    claimedBy: a.string(),
    claimedByName: a.string(),
    claimedAt: a.string(),
    /** Set by splitBundle on the carved-off half: the code it came from. */
    splitFrom: a.string(),
  }),

  Shelter: a.customType({
    shelterId: a.string().required(),
    name: a.string().required(),
    address: a.string(),
    city: a.string().required(),
    lat: a.float(),
    lng: a.float(),
    contact: a.string(),
    beds: a.integer(),
  }),

  ShelterRequest: a.customType({
    requestId: a.string().required(),
    shelterId: a.string().required(),
    city: a.string().required(),
    items: a.json().required(),
    requestedQty: a.integer().required(),
    committedQty: a.integer().required(),
    deliveredQty: a.integer().required(),
    priority: a.string().required(),
    status: a.string().required(),
    version: a.integer().required(),
    neededBy: a.string(),
    createdAt: a.string(),
    updatedAt: a.string(),
    /**
     * Written by amendRequest (§3.3). Added 18 Dec after a browser run showed
     * the Amendment Card and the shelter's "Last change" line reading fields
     * no layer declared. types.ts changed first, per the freeze rule above.
     */
    amendmentDiff: a.json(),
    amendmentSummary: a.string(),
    amendmentMaterial: a.boolean(),
  }),

  Run: a.customType({
    runId: a.string().required(),
    volunteerId: a.string().required(),
    status: a.string().required(),
    hubId: a.string().required(),
    shelterId: a.string().required(),
    bundleId: a.string().required(),
    requestId: a.string().required(),
    stops: a.json(),
    snapshotItems: a.json(),
    requestVersionSeen: a.integer(),
    /** Set at claim time. `startedAt` is set later, by startRun (W7). */
    claimedAt: a.string(),
    startedAt: a.string(),
    deliveredAt: a.string(),
  }),

  LedgerEvent: a.customType({
    eventId: a.string().required(),
    type: a.string().required(),
    hubId: a.string().required(),
    sku: a.string(),
    delta: a.integer(),
    actor: a.string(),
    runId: a.string(),
    bundleId: a.string(),
    requestId: a.string(),
    at: a.string(),
    reason: a.string(),
  }),

  // ── The error contract (§6) — one shape for every mutation ──────────────
  AppError: a.customType({
    /** One of the seven codes in packages/domain/errors.ts. */
    code: a.string().required(),
    message: a.string().required(),
    /** ErrorContext — who won, the new version, the real available qty. */
    context: a.json(),
  }),

  ClaimBundleData: a.customType({
    runId: a.string().required(),
    bundleId: a.string().required(),
    requestId: a.string().required(),
    claimedAt: a.string().required(),
    replayed: a.boolean().required(),
  }),

  ClaimBundleResult: a.customType({
    ok: a.boolean().required(),
    data: a.ref('ClaimBundleData'),
    error: a.ref('AppError'),
    /** Ranked alternatives when the caller LOST the race (§2.7). */
    alternatives: a.json(),
  }),

  MutationResult: a.customType({
    ok: a.boolean().required(),
    data: a.json(),
    error: a.ref('AppError'),
  }),

  // ── Reads: JS resolvers straight to DynamoDB, no Lambda (§6) ────────────
  listHubs: a
    .query()
    .arguments({ city: a.string() })
    .returns(a.ref('Hub').array())
    .authorization((allow) => [allow.authenticated()])
    .handler(a.handler.custom({ dataSource: DDB, entry: './resolvers/listHubs.js' })),

  listHubStock: a
    .query()
    .arguments({ hubId: a.string().required() })
    .returns(a.ref('HubStock').array())
    .authorization((allow) => [allow.authenticated()])
    .handler(a.handler.custom({ dataSource: DDB, entry: './resolvers/listHubStock.js' })),

  listBundles: a
    .query()
    .arguments({ hubId: a.string() })
    .returns(a.ref('Bundle').array())
    .authorization((allow) => [allow.authenticated()])
    .handler(a.handler.custom({ dataSource: DDB, entry: './resolvers/listBundles.js' })),

  /** The board (§5 access pattern 3): GSI1 PK=STATUS#AVAILABLE#<city>. */
  listBoardBundles: a
    .query()
    .arguments({ city: a.string().required(), status: a.string() })
    .returns(a.ref('Bundle').array())
    .authorization((allow) => [allow.authenticated()])
    .handler(a.handler.custom({ dataSource: DDB, entry: './resolvers/listBoardBundles.js' })),

  listRequests: a
    .query()
    .arguments({ shelterId: a.string().required() })
    .returns(a.ref('ShelterRequest').array())
    .authorization((allow) => [allow.authenticated()])
    .handler(a.handler.custom({ dataSource: DDB, entry: './resolvers/listRequests.js' })),

  /** All open needs in the city (§5 access pattern 6). */
  listOpenNeeds: a
    .query()
    .arguments({ city: a.string().required() })
    .returns(a.ref('ShelterRequest').array())
    .authorization((allow) => [allow.authenticated()])
    .handler(a.handler.custom({ dataSource: DDB, entry: './resolvers/listOpenNeeds.js' })),

  /** Volunteer's runs (§5 access patterns 7-9); stops are embedded. */
  listRuns: a
    .query()
    .arguments({ volunteerId: a.string().required(), status: a.string() })
    .returns(a.ref('Run').array())
    .authorization((allow) => [allow.authenticated()])
    .handler(a.handler.custom({ dataSource: DDB, entry: './resolvers/listRuns.js' })),

  /** Hub activity feed (§3.4) — v1 ships the feed, the replay is [v2]. */
  listLedger: a
    .query()
    .arguments({ hubId: a.string().required(), limit: a.integer() })
    .returns(a.ref('LedgerEvent').array())
    .authorization((allow) => [allow.authenticated()])
    .handler(a.handler.custom({ dataSource: DDB, entry: './resolvers/listLedger.js' })),

  // ── Mutations ───────────────────────────────────────────────────────────

  /** ★ THE CORE OF THE PROBLEM STATEMENT (§3.1 / W5). Shikhar. */
  claimBundle: a
    .mutation()
    .arguments({
      bundleId: a.string().required(),
      hubId: a.string().required(),
      requestId: a.string().required(),
      shelterId: a.string().required(),
      volunteerId: a.string().required(),
      volunteerName: a.string(),
      qty: a.integer().required(),
      expectedBundleVersion: a.integer().required(),
      expectedRequestVersion: a.integer().required(),
      idempotencyKey: a.string().required(),
    })
    .returns(a.ref('ClaimBundleResult'))
    .authorization((allow) => [allow.authenticated()])
    .handler(a.handler.function(claimBundle)),

  /** Kinjal — W1 */
  createDonationIntake: a
    .mutation()
    .arguments({
      hubId: a.string().required(),
      category: a.string().required(),
      size: a.string().required(),
      condition: a.string().required(),
      qty: a.integer().required(),
      actor: a.string(),
    })
    .returns(a.ref('MutationResult'))
    .authorization((allow) => [allow.authenticated()])
    .handler(a.handler.function(createDonationIntake)),

  /** Kinjal — W2 */
  createBundle: a
    .mutation()
    .arguments({
      hubId: a.string().required(),
      items: a.json().required(),
      actor: a.string(),
    })
    .returns(a.ref('MutationResult'))
    .authorization((allow) => [allow.authenticated()])
    .handler(a.handler.function(createBundle)),

  /**
   * Kinjal — W2b. Carve a smaller bundle out of an AVAILABLE one.
   *
   * `items` is the part to take OFF, not the part to keep. It reads the way a
   * hub manager says it ("split ten blankets off B-4F2") and it means a caller
   * who sends a line the bundle does not hold is refused, rather than silently
   * emptying it.
   *
   * Moves no stock: both halves stay `allocated` at the same hub (§5).
   */
  splitBundle: a
    .mutation()
    .arguments({
      bundleId: a.string().required(),
      hubId: a.string().required(),
      items: a.json().required(),
      actor: a.string(),
    })
    .returns(a.ref('MutationResult'))
    .authorization((allow) => [allow.authenticated()])
    .handler(a.handler.function(splitBundle)),

  /** Parth — W3 */
  createRequest: a
    .mutation()
    .arguments({
      shelterId: a.string().required(),
      items: a.json().required(),
      priority: a.string().required(),
      neededBy: a.string(),
      actor: a.string(),
    })
    .returns(a.ref('MutationResult'))
    .authorization((allow) => [allow.authenticated()])
    .handler(a.handler.function(createRequest)),

  /** ★ Parth — W8, the SECOND graded requirement. Version bump + item diff. */
  amendRequest: a
    .mutation()
    .arguments({
      shelterId: a.string().required(),
      requestId: a.string().required(),
      items: a.json().required(),
      expectedVersion: a.integer().required(),
      actor: a.string(),
    })
    .returns(a.ref('MutationResult'))
    .authorization((allow) => [allow.authenticated()])
    .handler(a.handler.function(amendRequest)),

  /** Parth — W7. Reality wins over plan: delivered qty is what was handed over. */
  confirmDelivery: a
    .mutation()
    .arguments({
      runId: a.string().required(),
      volunteerId: a.string().required(),
      shelterId: a.string().required(),
      requestId: a.string().required(),
      hubId: a.string().required(),
      deliveredItems: a.json().required(),
      receivedBy: a.string(),
      requestVersionSeen: a.integer(),
    })
    .returns(a.ref('MutationResult'))
    .authorization((allow) => [allow.authenticated()])
    .handler(a.handler.function(confirmDelivery)),

  /**
   * Aaryaa — W7. The volunteer has the bundle and is driving.
   *
   * CLAIMED -> IN_PROGRESS, which is what makes §5 access pattern 7
   * (`SK begins_with RUN#IN_PROGRESS`) mean a van that is actually out.
   */
  startRun: a
    .mutation()
    .arguments({
      runId: a.string().required(),
      volunteerId: a.string().required(),
      actor: a.string(),
    })
    .returns(a.ref('MutationResult'))
    .authorization((allow) => [allow.authenticated()])
    .handler(a.handler.function(startRun)),

  // ── Subscriptions (§6) ──────────────────────────────────────────────────
  // Aaryaa owns onBundleChanged, Parth owns onRequestAmended.
  // §12 risk row: if sockets misbehave, the 3s polling fallback goes behind a
  // flag. Never debug sockets at 2am.

  onBundleChanged: a
    .subscription()
    .for(a.ref('claimBundle'))
    .arguments({ city: a.string() })
    .authorization((allow) => [allow.authenticated()])
    .handler(a.handler.custom({ entry: './resolvers/onBundleChanged.js' })),

  onRequestAmended: a
    .subscription()
    .for(a.ref('amendRequest'))
    .arguments({ requestId: a.string() })
    .authorization((allow) => [allow.authenticated()])
    .handler(a.handler.custom({ entry: './resolvers/onRequestAmended.js' })),
});

export type Schema = ClientSchema<typeof schema>;

export const data = defineData({
  schema,
  authorizationModes: {
    defaultAuthorizationMode: 'userPool',
  },
});
