# Blanket Run — Master Plan

**AWS Winter Hack · Team of 4 (Shikhar, Kinjal, Parth, Aaryaa)**
Stack: **Amplify Gen 2 + Lambda + DynamoDB** · Budget: **$0, always-free tier only**

---

## 0. SCOPE LOCK — ship by 19 Dec, evening

**Clock: 17 Dec evening → 19 Dec ~16:00. About 22 productive hours each, ~88 person-hours.**

The rest of this document is the full design. **This section overrides it on scope and
schedule.** Anything marked **`[v2]`** below or elsewhere is designed, documented, and
deliberately not built before the deadline — say so plainly rather than half-building it.

### What ships (24 deliverables, 6 each)

Everything the problem statement actually asks for, and nothing else:

| PS requirement | What ships |
| --- | --- |
| What each collection point has | Hub intake + stock board |
| What nearby shelters asked for | Shelter request composer + open-needs list |
| Which pickups volunteers claimed | Volunteer board + claimed-runs view |
| **Two volunteers claim the same bundle** | `claimBundle` — the 5-item conditional transaction, §3.1 |
| **Needs change mid-route** | `amendRequest` + version bump + Amendment Card, §3.3 |

### What is cut, and why it costs nothing

| Cut | Reason |
| --- | --- |
| **Holds, hold countdown, sweeper, TTL, read-time guard** `[v2]` | Direct claim answers the double-claim requirement in full. Holds answer "give the volunteer time to drive" — a refinement, not the requirement. Biggest single saving: ~8 items and an EventBridge cron. |
| **Audit, drift table, `reconcileHub`, `auditHub`, `replayLedger`** `[v2]` | Ledger events are still **written** (one Put already inside the claim transaction) and shown as an activity feed. Only the replay-and-compare math is deferred. |
| **Live map (Leaflet)** `[v2]` | Replaced by a list with a distance label. Map integration is hours of fiddling for no graded value. |
| **Public board (W10)** `[v2]` | Merged into the hub and shelter views. |
| **Photo upload, S3, proof-of-delivery images** `[v2]` | Delivered quantities only. |
| **Weighted `matchSuggest` + vitest suite** `[v2]` | Replaced by: filter by category, sort by distance. |
| **Redirect engine, `splitBundle`, `closeRequest`** `[v2]` | `closeRequest` folds into `confirmDelivery`. |
| **Four sandboxes in four regions** | **One shared sandbox in `ap-south-1`**, deployed by Shikhar. The schema freezes in hour 3 and only Shikhar edits it, so per-person sandboxes buy nothing and cost four AWS setups. Still $0: one sandbox, one 25/25 allowance. §14's region table is `[v2]`. |
| **Cognito four groups + group routing** | Cognito email auth + a `role` attribute and one entry screen. |
| **`reconcileRun` four-quadrant classifier** | Simple item-level diff + accept/decline. The quadrant table is `[v2]`. |

### What must NOT be cut

- `packages/domain/types.ts` and `packages/fixtures` — these **save** time, they do not cost
  it. They are why four people can work in parallel for two days (§8).
- The §5 **stock state-transition table**. Three people write those counters; the table is
  the only thing standing between you and silent drift.
- The §3.1 cancellation-reason → typed error mapping. That mapping *is* the submission.

### Hour-by-hour

| When | What | Gate |
| --- | --- | --- |
| **17 Dec, 20:00–24:00** | The four foundations, in parallel (item 1 on each list in §9) | Schema deployed · `types.ts`, `ui` v0, fixtures all on `main` |
| **18 Dec, 09:00–13:00** | Feature slice 1 each, against fixtures | — |
| **18 Dec, 14:00–19:00** | Feature slice 2 each | — |
| **18 Dec, 20:00–21:30** | **GOLDEN PATH — thin chain on real data, all four present** | intake → bundle → request → **claim** → run visible |
| **18 Dec, 21:30–23:00** | Fix whatever the checkpoint broke | — |
| **19 Dec, 09:00–13:00** | Amendment chain (Parth + Aaryaa pair); others finish screens | Amendment Card accepts a real diff |
| **19 Dec, 13:00–15:00** | Integration, `race.ts` 10-way, bug fix | Exactly one claim wins |
| **19 Dec, 15:00–16:00** | **FREEZE** · final deploy to `prod` | — |
| **19 Dec, 16:00–18:00** | Buffer + README | — |

**If the 18 Dec golden path fails, cut from the `[v2]` list — never move the checkpoint.**
An integration break found on the 19th afternoon is the only unrecoverable failure.

---

## 1. The problem, restated sharply

A volunteer group has donated blankets and jackets sitting in a pile across several
**collection points**. Nearby **shelters** need specific things in specific quantities.
**Volunteers** drive between them. Today this runs on WhatsApp groups and a shared
spreadsheet, so three things break constantly:

| Failure in the real world | What it costs |
| --- | --- |
| Two volunteers drive to the same hub for the same bundle | One wasted trip, one angry volunteer |
| Shelter's need changes while a volunteer is already driving | Wrong goods delivered, goods come back |
| Nobody knows actual stock — the sheet is always stale | Over-collection of blankets, zero jackets |

The hard requirement in the problem statement is **concurrency and freshness**, not CRUD.
So the system must be built so that *correctness under contention* is the central feature.

### The model we are building to

> **Blinkit for warmth.** Collection points are dark stores, shelter needs are orders,
> volunteers are the delivery fleet — with real stock reservations, live availability,
> and in-flight order amendments.

| Blinkit | Blanket Run | What we inherit |
| --- | --- | --- |
| Dark store | Collection point / **Hub** | Per-location inventory, not global |
| SKU + stock count | Category + size + condition | Typed catalogue, countable units |
| Customer order | **Shelter request** | Line items, priority, partial fulfilment |
| Cart reservation (soft hold) | **Hold** on a bundle, 10 min TTL | Solves double-claim without locks |
| Rider accepts order | Volunteer **claims** a pickup | First-writer-wins, loser gets alternatives |
| Live order tracking | **Run** tracker with stops | Subscriptions, status, proof of delivery |
| "Item out of stock, substitute?" | **Amendment card** mid-route | Reality beats plan |
| Order ledger / reconciliation | **Stock ledger** (append-only) | Audit, zero drift, replayable |

We are *not* copying Blinkit's UI. We are copying its **inventory discipline** — that is
the part that answers the hard requirement.

---

## 2. Non-negotiable design principles

Every PR gets checked against these.

1. **Never `SET stock = x`. Only `ADD stock ±delta` with a condition.**
   Absolute writes lose updates. Deltas with `ConditionExpression` cannot.
2. **Every state change writes a ledger event.** Stock numbers are a *derived cache*;
   the ledger is the truth. If they disagree, the ledger wins and we can prove it.
3. **Two-phase pickup: Hold → Claim.** `[v2]` A hold is cheap and expires. A claim is
   confirmed physically at the hub. Never let the UI tap and the van arrival be the same
   event. *v1 claims directly from `AVAILABLE`; the tap is the claim.*
4. **Reality wins over plan.** Delivered quantity is what the volunteer actually handed
   over, never what the route said. The run is intent; the ledger is fact.
5. **Never silently reroute a human who is driving.** Amendments are *proposed*, the
   volunteer accepts.
6. **Mutations carry a client-generated `idempotencyKey`.** Volunteers are on two bars of
   signal in a basement. Retries must not double-decrement. *v1 enforces this on
   `claimBundle`, the only mutation where a retry can cost real stock.*
7. **Losing a race is a first-class UX state, not an error toast.** "Claimed 3s ago by
   Priya — here are 3 similar bundles nearby" is the product.
8. **Read-time staleness guard.** `[v2]` Anything `HELD` with `holdExpiresAt < now` is
   treated as `AVAILABLE` on read, even before the sweeper runs. Correctness must not depend
   on a cron. *Moot in v1, which has no holds and no crons at all.*
9. **$0 is a design constraint, not an afterthought.** Every index, every cron tick and every
   logged byte is budgeted against the always-free allowance in §16. If a feature needs a
   paid service, it does not ship. This is why we run **one** GSI, not three.

---

## 3. How we solve "the hard part"

### 3.1 Two volunteers claim the same bundle

**Mechanism: DynamoDB `TransactWriteItems` with per-item `ConditionExpression`.**
No lock table, no lease renewal, no stuck locks when a phone dies in a tunnel.

`claimBundle({ bundleId, requestId, volunteerId, qty, expectedBundleVersion, expectedRequestVersion, idempotencyKey })`

```
Step 0  Idempotency gate
        PutItem IDEM#<key>   Condition: attribute_not_exists(PK)
        -> already exists? return the stored response verbatim, do nothing else.

Step 1  TransactWriteItems (all-or-nothing, 5 items)
  a) Update HUB#<h> / BUNDLE#<b>
       SET #status='CLAIMED', claimedBy=:v, claimedAt=:now  ADD version :one
       Condition: #status = 'AVAILABLE'
                  AND version = :expectedBundleVersion
       -- [v2] with holds this also allows 'HELD' when heldBy = :v
  b) Update SHELTER#<s> / REQ#<r>
       ADD committedQty :qty
       Condition: version = :expectedRequestVersion
                  AND committedQty + :qty <= requestedQty
                  AND #status = 'OPEN'
  c) Update HUB#<h> / STOCK#<cat>#<size>
       ADD allocated :negQty, committed :qty
       Condition: allocated >= :qty
  d) Put    VOL#<v> / RUN#IN_PROGRESS#<runId>
       Condition: attribute_not_exists(PK)
  e) Put    LEDGER#<h> / <iso8601>#<eventId>     (append-only, unconditional)

Step 2  On TransactionCanceledException, read CancellationReasons[] by index:
        [0] ConditionalCheckFailed -> 409 ALREADY_CLAIMED      + who/when + alternatives
        [1] ConditionalCheckFailed -> 409 REQUEST_CHANGED      + new version + new needs
        [2] ConditionalCheckFailed -> 409 INSUFFICIENT_STOCK   + actual available
        [3] ConditionalCheckFailed -> 409 RUN_ALREADY_EXISTS   (retry collision, benign)
```

The loser never sees "something went wrong". The loser sees *why*, *who won*, and
*what to do instead* — because we map the cancellation reason index to a typed error.

**Why not a pessimistic lock table with leases:** it needs lease renewal, a stuck-lock
reaper, and it still cannot express "and the shelter's need has not changed". Conditional
transactions express the entire invariant in one atomic statement with zero extra
infrastructure.

### 3.2 Holds, so a volunteer can actually drive to the hub `[v2]`

> **Not built before 19 Dec (§0).** The design below is complete and is the first thing to
> add after the deadline. v1 goes straight from `AVAILABLE` to `CLAIMED`.

Tapping **"I'll take this"** places a 10-minute `HOLD`:

- `HOLD#<bundleId>` row with `ttl` (epoch seconds) and `heldBy`.
- Bundle flips `AVAILABLE -> HELD` in the same transaction.
- Other volunteers see it greyed out with a live countdown.
- `holdExpiresAt` is also checked **on read** (principle 8) — so correctness does not wait
  on a cron, and DynamoDB TTL's best-effort 48h deletion window cannot hurt us.
- An **EventBridge rule every 5 minutes** runs `sweepExpiredHolds`: query
  `GSI1 = STATUS#HELD`, release anything past expiry with a conditional write, emit a
  `HOLD_EXPIRED` ledger event.

DynamoDB TTL is used only to garbage-collect the hold row. Never for business logic.

> **Why 5 minutes and not 1:** principle 8 already makes the UI correct the instant a hold
> lapses, so the cron is pure garbage collection and its cadence cannot affect correctness.
> Dropping from 1 min to 5 min cuts cron Lambda invocations and log volume 5× for free.
> This is the clearest example of a correctness decision paying for itself in the budget.

### 3.3 Shelter's needs change mid-route

Every request carries a monotonic `version`. Editing it:

1. `amendRequest` Lambda bumps `version`, writes a `REQUEST_AMENDED` ledger event with the
   item-level diff.
2. Publishes to the AppSync subscription `onRequestAmended(requestId)` **and**
   `onRunAmended(runId)` for every in-flight run touching that request.
3. The item-level diff is computed and shown. **v1 computes it inside `amendRequest`** and
   presents it directly. `[v2]` moves it to a `reconcileRun` Lambda that classifies each
   change against where the goods physically are:

| Diff | Still at hub | Already in the van |
| --- | --- | --- |
| Item no longer needed | Cancel that leg, release hold, return stock | Propose redirect to nearest shelter with an open need for it |
| Quantity reduced | Reduce pickup qty | Propose split delivery / carry-forward surplus |
| Quantity increased | Add to same pickup if hub has it | Propose an extra hub stop en route |
| New item type | Search hubs on the route corridor | Propose extra stop, or flag as a second run |

4. The volunteer's phone shows an **Amendment Card**:
   `Shelter changed their ask: −15 blankets, +15 jackets.`
   `[ Accept new plan ]  [ Keep original ]  [ Call shelter ]`
   Nothing changes until the volunteer taps. `run.requestVersionSeen` records which
   version they agreed to.
5. If `confirmDelivery` arrives against a stale version, we **still record the actual
   handed-over quantities** and flag `DELIVERED_AGAINST_STALE_PLAN` in the ledger.
   Reality wins over plan.

### 3.4 Stock accuracy, provably

The ledger is append-only and every event is
`{ eventId, type, hubId, sku, delta, actor, runId, at, reason }`.
**v1 writes every event**; the replay is `[v2]`. A `reconcileHub` Lambda replays the ledger
for a hub and compares the sum to the materialised `STOCK#` counters — drift should be
exactly **0** — and the Admin **Audit tab** renders `computed vs stored vs drift` per SKU.
Because the events are all written from day one, that replay can be added later over real
history. v1 ships the **activity feed**: the same events, read in order, unaggregated.

---

## 4. Architecture

```
                          ┌──────────────────────────────┐
  Hub Console  ─┐         │   Amplify Hosting (CDN)       │
  Shelter Console┼──────▶ │   React + Vite + TS           │
  Volunteer PWA ─┘        └──────────────┬───────────────┘
                                         │ Amplify Data client (typed)
                              ┌──────────▼───────────┐
                              │  AppSync GraphQL      │
                              │  + Cognito authz      │
                              │  + Subscriptions      │
                              └───┬───────────────┬───┘
         simple reads/writes      │               │   transactional mutations
         (JS resolvers, direct)   │               │   (Lambda resolvers)
              ┌───────────────────▼┐  ┌───────────▼──────────────────┐
              │   DynamoDB          │  │ Lambda  (v1 — all six)        │
              │  single table       │◀─┤ claimBundle       (Shikhar)   │
              │  BlanketRun         │  │ createDonationIntake (Kinjal) │
              │  PROVISIONED        │  │ createBundle         (Kinjal) │
              │  25 WCU / 25 RCU    │  │ createRequest         (Parth) │
              │  1 GSI              │  │ amendRequest          (Parth) │
              └────────────────────┘  │ confirmDelivery       (Parth) │
                                       └──────────────────────────────┘
```

**v1 has no scheduled work at all.** The sweeper and the reconciler were the only crons, and
both are `[v2]`, so there is no EventBridge, no TTL and no cron Lambda to configure or pay
for. `startRun` and `matchList` are thin enough to be JS resolvers rather than Lambdas.

`[v2]` adds back: `holdBundle`/`releaseHold`/`sweepExpiredHolds` on a 5-min EventBridge rule,
`reconcileHub`/`auditHub` on a 15-min rule, `reconcileRun`, and the weighted `matchSuggest`.

**Deliberately absent, because none of it is free:** DynamoDB Streams (nothing consumes
them), SNS/SMS, Amazon Location Service, any VPC, and therefore any **NAT Gateway** — the
single most common way a hackathon team gets a surprise bill. Lambda reaches DynamoDB over
the public API with IAM. Nobody "secures" it into a VPC.

**Why Amplify Gen 2:** TypeScript-defined backend (`defineData`, `defineFunction`,
`defineAuth`), typed `generateClient<Schema>()` on the frontend, and git-branch-based deploys.
**One shared sandbox** for v1 (§0): the schema freezes on night one and only Shikhar edits
it, so per-person sandboxes cost four AWS setups and buy nothing. Per-developer sandboxes are
`[v2]`, and so is §14's region table.

**Auth:** Cognito email sign-in plus a `role` attribute (`hub` / `shelter` / `volunteer`),
read by a single entry screen. The four Cognito **groups** with per-model authorization rules
are `[v2]` — v1 authorizes by role attribute, which is enough for one trusted team and saves
the group-plumbing hours. Threat protection stays **off** (it is a paid add-on).

**Maps:** none in v1 — addresses and a distance label in a list. `[v2]` adds Leaflet +
OpenStreetMap tiles (permanently free, no AWS cost, no API key).
Distances come from a `haversine()` in `packages/domain`, not from a routing API.
Amazon Location Service is **out of scope** — it is the one service in the original sketch
with no reliable free allowance, and straight-line distance is honest enough for a city
with four hubs. (OSM's public tile policy is fine at this volume; a real deployment would
move to a hosted basemap.)

**Notifications:** no SNS, no SMS. Volunteers and shelters are notified through the AppSync
subscription they already hold open, plus browser **Web Push** for background alerts — zero
AWS cost, and it sidesteps India's DLT registration for SMS senders entirely.

---

## 5. Data model — single DynamoDB table `BlanketRun`

`PK` / `SK`, plus exactly one index pair: `GSI1PK` / `GSI1SK`.

| Entity | PK | SK | Key attributes |
| --- | --- | --- | --- |
| Hub | `HUB#<hubId>` | `META` | name, address, lat, lng, hours, contact, capacity |
| Hub stock (aggregate) | `HUB#<hubId>` | `STOCK#<cat>#<size>` | available, allocated, committed, version |
| Bundle | `HUB#<hubId>` | `BUNDLE#<bundleId>` | items[], totalQty, status, version, heldBy, holdExpiresAt, claimedBy, photoKey |
| Hold `[v2]` | `HOLD#<bundleId>` | `HOLD` | heldBy, createdAt, **ttl** |
| Shelter | `SHELTER#<id>` | `META` | name, lat, lng, contact, beds |
| Request | `SHELTER#<id>` | `REQ#<requestId>` | items[], requestedQty, committedQty, deliveredQty, priority, status, **version**, neededBy |
| Volunteer | `VOL#<id>` | `META` | name, phone, vehicle, capacityUnits, active |
| Run | `VOL#<volunteerId>` | `RUN#<status>#<runId>` | hubId, shelterId, **stops[] embedded**, snapshotItems[], requestVersionSeen, startedAt |
| Ledger event | `LEDGER#<hubId>` | `<iso>#<eventId>` | type, sku, delta, actor, runId, reason |
| Idempotency | `IDEM#<key>` | `RESULT` | response, **ttl** (24h) |

### Index — exactly one

| Index | PK | SK | Serves |
| --- | --- | --- | --- |
| **GSI1** the board | `STATUS#<status>#<city>` | `<sortKey>` | every claimable bundle, every open need, and the hold sweeper |

`GSI1SK` is a generic string whose meaning depends on the entity — `<category>#<updatedAt>`
for bundles, `<priority>#<neededBy>` for requests. DynamoDB indexes are schemaless, so one
index serves both; only items that set `GSI1PK` are projected into it.

**Why one GSI and not three.** Each GSI is a full extra write on every indexed mutation, and
the 25 WCU always-free allowance is shared across the base table *and* all its indexes. Three
GSIs would have made a single claim transaction cost ~4× the write capacity. Collapsing to
one was possible because:

- **A volunteer-runs index was unnecessary** once runs are keyed `PK=VOL#<id>`,
  `SK=RUN#<status>#<runId>` and stops are **embedded in the run item** as a list. Runs have
  at most six stops, nowhere near the 400 KB item limit, and the client always arrives at a
  run from the volunteer's own list, so it never needs a lookup by bare `runId`.
- **A geohash index was over-engineering for one city.** Open needs ride on GSI1 as
  `STATUS#OPEN#<city>`, and `matchSuggest` filters by distance **in the Lambda** with a pure
  `haversine()`. Six shelters is six distance calculations — microseconds, zero extra writes,
  and far easier to unit-test than a geohash scheme.

Fewer indexes is a better design at this scale, independent of cost.

### Access patterns

1. Hub dashboard, stock by category → `PK=HUB#h, SK begins_with STOCK#`
2. Hub bundles → `PK=HUB#h, SK begins_with BUNDLE#`
3. Board of everything claimable → `GSI1 PK=STATUS#AVAILABLE#<city>`
4. Expired holds → `GSI1 PK=STATUS#HELD#<city>`, filter `holdExpiresAt < now`
5. Shelter's own requests → `PK=SHELTER#s, SK begins_with REQ#`
6. All open needs in the city → `GSI1 PK=STATUS#OPEN#<city>`, distance filtered in Lambda
7. Volunteer's active run → `PK=VOL#v, SK begins_with RUN#IN_PROGRESS`
8. Volunteer's history → `PK=VOL#v, SK begins_with RUN#DELIVERED`
9. Run detail + stops → same item as 7 (stops are embedded, no second read)
10. Hub ledger / audit replay → `PK=LEDGER#h` (time-ordered)
11. Idempotency lookup → `PK=IDEM#<key>`
12. Admin rollups, delivered-this-week, drift report, volunteer totals — all derived
    from 1, 3, 6 and 10 with filters.

Every pattern is a `Query` on a partition. **There is not one `Scan` in the application.**

**Catalogue (keep it small):** categories `BLANKET | JACKET | SLEEPING_BAG | WARM_WEAR`,
sizes `ADULT | CHILD | INFANT`, condition `NEW | GOOD | WORN`.
Only `NEW | GOOD` are dispatchable; `WORN` routes to a recycling bucket.

### Stock state transitions — frozen Day 1, the single source of truth

Three people write these counters, so there is exactly one table that says who moves what.
**Every quantity lives in exactly one counter at any moment.** If an operation is not in this
table, it does not touch stock.

| Counter | Meaning | Who may move it |
| --- | --- | --- |
| `available` | loose at the hub, not in any bundle | Kinjal |
| `allocated` | inside a bundle, not yet claimed | Kinjal (in), Shikhar (out) |
| `committed` | claimed against a request, in transit | Shikhar (in), Parth (out) |
| *(gone)* | delivered — leaves the stock row entirely | Parth |

| Operation | Owner | `available` | `allocated` | `committed` | Bundle status |
| --- | --- | --- | --- | --- | --- |
| `createDonationIntake` | Kinjal | **+q** | — | — | — |
| `createBundle` | Kinjal | **−q** | **+q** | — | → `AVAILABLE` |
| `claimBundle` | Shikhar | — | **−q** | **+q** | → `CLAIMED` |
| `confirmDelivery` | Parth | — | — | **−q** | → `DELIVERED` |
| `splitBundle` `[v2]` | Kinjal | — | — | — | two bundles, same total |
| *dissolve bundle* `[v2]` | Kinjal | **+q** | **−q** | — | → `CANCELLED` |
| `holdBundle` `[v2]` | Shikhar | — | — | — | → `HELD` |
| `sweepExpiredHolds` `[v2]` | Shikhar | — | — | — | → `AVAILABLE` |
| `releaseHold` `[v2]` | Shikhar | — | — | — | → `AVAILABLE` |

**Read the two no-op rows carefully.** A volunteer's hold is a claim on *who may take the
bundle*, not on the goods — the goods were already moved out of `available` when the bundle
was created. Hold, expiry and release move **only `BUNDLE.status`**, never a counter.

> **Naming rule:** the word *held* is banned on the stock row. `allocated` means "in a
> bundle"; `HELD` is a bundle **status** meaning "a volunteer has reserved it". The original
> draft used `held` for both and produced three wrong transitions across three owners —
> `available` decremented twice per bundle, `allocated` never drained, and hold expiry
> returning goods the bundle still owned. One overloaded word, invisible drift.

**The invariant:**
`available + allocated + committed + delivered == Σ(intake events)` for every SKU at every hub.

In v1 this is asserted at the end of `scripts/race.ts` and checked by eye on the activity
feed; `[v2]`'s `reconcileHub` asserts it continuously. **Check it manually after the golden
path on 18 Dec** — if it does not hold, a transition in the table above is wrong, and that is
far cheaper to find on the 18th than on the 19th.

### Capacity budget

Billing mode is **PROVISIONED**, not on-demand. The always-free 25 WCU / 25 RCU covers only
provisioned capacity, and it is shared across the table and its index:

| Consumer | WCU | RCU |
| --- | --- | --- |
| `BlanketRun` base table | 15 | 15 |
| `GSI1` | 10 | 10 |
| **Total** | **25** | **25** |

A `claimBundle` transaction costs **10 WCU** (5 items × 2 WCU, since transactional writes are
double) plus ~2 WCU of GSI1 propagation for the bundle status change. So ~1 claim/second
sustained, with DynamoDB's burst credit (up to 300 s of unused capacity) absorbing spikes.

Set this explicitly in `amplify/data/resource.ts` — **Amplify Gen 2 defaults tables to
on-demand**, which is outside the always-free allowance. This is the single most important
line in the backend for staying at $0.

> **Honest caveat:** 25 WCU will throttle a heavily concurrent burst. `scripts/race.ts`
> therefore fires **10 concurrent claims**, which exercises exactly the same invariant; the
> AWS SDK retries throttles with exponential backoff automatically, and `race.ts` reports
> throttles separately from condition failures so a result is never ambiguous. If throttling
> ever interferes with correctness testing, the escape hatch is one line — flip the base
> table to on-demand, which costs cents against the signup credit. That is a late decision,
> not a Day 1 one.

---

## 6. API surface (AppSync)

| Operation | Kind | Resolver | Owner |
| --- | --- | --- | --- |
| `listHubs`, `getHub`, `listHubStock`, `listBundles` | Query | JS resolver → DDB | Kinjal |
| `createDonationIntake` | Mutation | Lambda (ledger + delta) | Kinjal |
| `createBundle` | Mutation | Lambda (conditional) | Kinjal |
| `listRequests`, `getRequest` | Query | JS resolver → DDB | Parth |
| `createRequest` | Mutation | Lambda | Parth |
| `amendRequest` | Mutation | Lambda (version bump + diff) | Parth |
| `confirmDelivery` | Mutation | Lambda (writes `REQ#`) | Parth |
| `matchList(requestId)` | Query | Lambda (category + distance) | Parth |
| **`claimBundle`** | Mutation | **Lambda (TransactWriteItems)** | Shikhar |
| `startRun` | Mutation | Lambda (writes `RUN#` only) | Aaryaa |
| `onBundleChanged(city)` | Subscription | AppSync | Aaryaa |
| `onRequestAmended(requestId)` | Subscription | AppSync | Parth |
| `splitBundle`, `closeRequest`, `arriveAtStop` `[v2]` | — | — | — |
| `holdBundle`, `releaseHold`, `sweepExpiredHolds` `[v2]` | — | — | — |
| `reconcileHub`, `auditHub`, `reconcileRun` `[v2]` | — | — | — |

**Error contract** — every mutation returns `{ ok, data, error: { code, message, context } }`.
v1 codes (seven): `ALREADY_CLAIMED`, `REQUEST_CHANGED`, `INSUFFICIENT_STOCK`,
`RUN_ALREADY_EXISTS`, `STALE_VERSION`, `NOT_AUTHORIZED`, `IDEMPOTENT_REPLAY`.
Plus `HOLD_EXPIRED` `[v2]`. §3.1 maps every transaction cancellation onto one of them, and
the frontend has a recovery state for each. Declared once as a union type in
`packages/domain/errors.ts`, so an unhandled code is a compile error, not a runtime surprise.
The frontend renders a specific recovery UI per code. This contract is frozen on Day 1 so
all four members can build against it in parallel.

---

## 7. Workflows, end to end

### W1 — Donation intake *(Kinjal)*

Trigger: volunteer drops off goods at a hub.

1. Hub manager opens **Intake** → picks category/size/condition, qty, optional photo.
2. `createDonationIntake` → `ADD available :qty` on the `STOCK#` row + `INTAKE` ledger event.
3. Optimistic UI updates instantly; subscription confirms.

Failure: none interesting. Intake only ever increases stock, so no contention.

### W2 — Bundle building *(Kinjal)*

Trigger: hub has loose stock; volunteers need a pickup-able unit.

1. Manager selects lines (e.g. 40 adult blankets + 10 child jackets) → **Create bundle**.
2. `createBundle` transaction: `ADD available -qty, allocated +qty` on each `STOCK#` row
   (condition `available >= qty`) + create `BUNDLE#` with `status=AVAILABLE, version=0`
   + `BUNDLE_CREATED` ledger event.
3. Bundle gets a short human code (`B-4F2`) shown/printed — used for pickup verification.

Failure: `INSUFFICIENT_STOCK` → UI shows actual available, offers to cap the bundle.

### W3 — Shelter posts a need *(Parth)*

1. Shelter staff adds line items, priority (`CRITICAL | HIGH | NORMAL`), `neededBy`.
2. `createRequest` → `REQ#` with `version=0, status=OPEN`, sets
   `GSI1PK=STATUS#OPEN#<city>`, `GSI1SK=<priority>#<neededBy>`.
3. Appears on the public board within ~1s via subscription.

### W4 — Matching *(Parth)*

**v1 ships `matchList`:** filter candidate bundles by category, sort by distance, show the
top 5. That is the whole thing — roughly thirty lines.

The weighted scorer below is `[v2]`. `matchSuggest(requestId)` is a **pure function**,
unit-tested, no ML:

```
score = 0.40 * categoryCoverage      // fraction of the ask this bundle covers
      + 0.25 * urgency               // CRITICAL=1.0, HIGH=0.6, NORMAL=0.3
      + 0.20 * proximity             // 1 / (1 + haversine_km(hub, shelter))
      + 0.10 * freshness             // older bundles surface first (FIFO stock rotation)
      + 0.05 * sizeFit               // adult/child/infant match
      - 0.50 * if(bundle.status != AVAILABLE)
```

Returns the top 5 with a human reason string:
*"covers 100% of the ask, 2.1 km away, oldest stock at this hub"*.
Explainability matters more here than accuracy.

Proximity is a `haversine()` computed **inside the Lambda** over the candidate bundles from
GSI1 — no geohash index, no routing API. With four hubs and six shelters that is at most 24
distance calculations per call.

### W5 — Claim *(Shikhar)* ← the core of the problem statement

1. Volunteer sees a bundle on the board, matched to an open need, and taps **Claim**.
2. `claimBundle` runs the 5-item transaction from §3.1, conditioned on
   `BUNDLE.status = 'AVAILABLE'` and both version numbers.
3. Winner gets a `Run`. Loser gets `ALREADY_CLAIMED` + three ranked alternatives + a one-tap
   "claim the closest one instead".
4. The bundle disappears from every other volunteer's board within ~1s via
   `onBundleChanged`.

Failure modes, all handled: already claimed, request changed, insufficient stock, duplicate
retry (idempotent replay returns the original result).

`[v2]` inserts a 10-minute hold between steps 1 and 2 (§3.2), so a volunteer can drive to the
hub without the bundle being taken en route, and the claim is confirmed physically against the
bundle code. **v1 deliberately collapses the tap and the claim** — it answers the double-claim
requirement identically, and holds are the first thing added after the deadline.

### W6 — Hold expiry sweeper *(Shikhar)* `[v2]`

> Not built before 19 Dec. v1 has no holds, therefore no sweeper and no cron.

EventBridge every 5 min → `sweepExpiredHolds` → query `GSI1 STATUS#HELD` → for each
expired: conditional write flipping `BUNDLE.status HELD -> AVAILABLE`, delete the hold row,
emit `HOLD_EXPIRED`. Plus the read-time guard so the UI is never wrong between ticks.

**No stock counters move here.** The goods stayed in the bundle the whole time — only the
volunteer's reservation lapsed. Touching `allocated` or `available` on hold expiry would
double-count the bundle's contents (§5 state table).

**Disabled in sandboxes, enabled only in `prod`.** Four sandboxes each running a cron means
four Lambdas firing forever even when nobody is working — the quietest way to burn free-tier
invocations and log volume. Gate it on an `ENABLE_CRONS` environment flag.

### W7 — Run execution & proof of delivery *(Aaryaa UI, Parth's write)*

1. Run shows its pickup and drop as a two-item list with addresses and a distance label.
   `[v2]` renders them as ordered stops on a Leaflet map with an **Arrive** tap per stop
   (`arriveAtStop`).
2. At the shelter: enter **actual** delivered quantities (pre-filled from plan, editable),
   plus the shelter staff name. `[v2]` adds a photo, resized client-side to 800px / ~80 KB
   JPEG before upload to S3.
3. `confirmDelivery` transaction: `ADD committed -qty` on stock, `ADD deliveredQty +qty` on
   the request, close the request if fully met, `DELIVERED` ledger event with the photo S3 key.
4. If delivered ≠ planned, the difference is recorded as `VARIANCE` with a reason — and
   surplus still in the van becomes a redirect candidate (W8).

### W8 — Mid-route amendment *(Parth + Aaryaa)*

Exactly as §3.3. Parth owns `amendRequest` and the item-level diff; Aaryaa owns the Amendment
Card UI and the accept/decline call. **This is the second graded requirement — it ships.**

v1 computes the diff inside `amendRequest` and shows it directly on the card
(`−15 blankets, +15 jackets` → accept / keep original). The `reconcileRun` four-quadrant
classifier and the surplus-redirect engine are `[v2]`; v1 handles the two cases that matter —
quantity changed, and item type changed — and leaves "redirect the surplus" to the volunteer
and a phone call.

### W9 — Audit & reconciliation *(Kinjal)* `[v2]`

> Not built before 19 Dec. **v1 still writes every ledger event** and renders them as an
> activity feed, so this can be added later over real history (§3.4).

EventBridge every 15 min → `reconcileHub` → `replayLedger(LEDGER#<hub>)` → compare to
`STOCK#` → write a `DriftReport`. Admin **Audit tab** renders `computed | stored | drift`
per SKU. Target: drift `0` at all times.

`auditHub` is the same replay exposed as an on-demand query for a single hub. Both call
`replayLedger()` in `packages/domain/ledger.ts`, and **both belong to Kinjal** — ledger replay
has exactly one owner, so there is no shared module to coordinate.

### W10 — Live board *(Aaryaa)* `[v2]`

> Not built as a separate screen before 19 Dec. Its parts ship inside the consoles instead:
> stock bars on Kinjal's stock board, open needs on Parth's list, and the activity feed on
> Kinjal's hub view. A single public read-only screen — hubs, needs, runs on a map, feed
> alongside — is the v2 consolidation.

---

## 8. Repo structure

```
blanket-run/
├─ amplify/
│  ├─ backend.ts                 # defineBackend — Shikhar owns this file
│  ├─ auth/resource.ts           # Cognito + 4 groups
│  ├─ data/resource.ts           # schema, authz, PROVISIONED capacity
│  └─ functions/
│     ├─ claim-bundle/           # Shikhar   ← v1
│     ├─ donation-intake/        # Kinjal    ← v1
│     ├─ create-bundle/          # Kinjal    ← v1
│     ├─ create-request/         # Parth     ← v1
│     ├─ amend-request/          # Parth     ← v1
│     └─ confirm-delivery/       # Parth     ← v1
│     #  [v2] hold-bundle/, sweep-expired-holds/, reconcile-hub/,
│     #       reconcile-run/, match-suggest/, run-progress/
├─ packages/
│  ├─ domain/                    # pure TS — Parth owns the package
│  │  ├─ types.ts                #   HAND-WRITTEN contract — the one source
│  │  │                          #   of truth; the schema conforms to this
│  │  ├─ errors.ts               #   the 8 error codes as a union type
│  │  ├─ diff.ts                 #   amendment item diff            ← v1
│  │  ├─ haversine.ts, sku.ts    #   geo + catalogue helpers        ← v1
│  │  └─ __tests__/              #   vitest on diff.ts + sku.ts     ← v1
│  │  #  [v2] scorer.ts (weighted matchSuggest), ledger.ts (replayLedger)
│  ├─ fixtures/                  # STATE-COMPLETE seed data, one slice per owner
│  │  ├─ hubs.ts                 #   hubs, stock, bundles in every status  (Kinjal)
│  │  ├─ shelters.ts             #   requests OPEN/PARTIAL/AMENDED/CLOSED  (Parth)
│  │  ├─ volunteers.ts           #   runs IN_PROGRESS/DELIVERED/CANCELLED  (Aaryaa)
│  │  ├─ ledger.ts               #   a replayable event history            (Kinjal)
│  │  └─ index.ts                #   loader: --only=hubs,shelters          (Kinjal)
│  └─ ui/                        # shared components, tokens, icons — Aaryaa owns
├─ apps/web/
│  └─ src/routes/
│     ├─ auth/                   # sign-in, group routing   (Shikhar)
│     ├─ hub/                    # W1, W2, W9               (Kinjal)
│     ├─ shelter/                # W3, W4, W8               (Parth)
│     ├─ volunteer/              # W5, W7, W8               (Aaryaa)
│     └─ board/                  # W10 live board           (Aaryaa)
├─ scripts/
│  ├─ seed.ts                    # 4 hubs, 6 shelters, 12 volunteers, realistic stock
│  ├─ race.ts                    # N concurrent claimBundle calls — contention harness
│  └─ reset.ts                   # one command back to a known state
├─ docs/
│  └─ ARCHITECTURE.md            # the diagram + decision records
├─ MASTER_PLAN.md                # this file — repo root, not docs/
└─ README.md
```

Five route folders, **six v1 function folders**, one owner each → **near-zero merge conflicts**.

### The two decouplers

Everything in §9 depends on these, and nothing else is allowed to become a dependency.

**1. `packages/domain/types.ts` is hand-written, not generated.** It is the contract: entity
shapes, the eight error codes, every status enum. The Amplify schema **conforms to it**, and a
single type-level assertion in CI proves the generated client still matches. Consequence:
nobody waits for `ampx sandbox` to succeed before writing a Lambda or a screen, and a schema
redeploy cannot break three people's builds at once.

**2. `packages/fixtures` is state-complete, not just an initial state.** It seeds bundles that
are already `AVAILABLE`, `HELD` and `CLAIMED`; requests already `OPEN`, `PARTIAL` and
`AMENDED`; runs already `IN_PROGRESS` and `DELIVERED`; and a ledger history long enough to
replay. **This is what makes the tasks independent** — every Lambda and every screen gets
realistic input for its own stage without an upstream feature having produced it. Shikhar
tests `claimBundle` against fixture bundles and fixture requests on Day 1, before `createBundle`
or `createRequest` exist.

Each owner writes their own fixture slice, so the fixture itself needs no coordination, and
the loader takes `--only=hubs,shelters` so a missing slice never blocks anyone.

---

## 9. Team split

### The ownership rule: one key prefix each

Not "owns a screen" — **owns a key prefix**. Every write to an item belongs to exactly one
person, so two people can never write the same item with different concurrency assumptions.

| Person | Owns every write to | In plain words |
| --- | --- | --- |
| **Shikhar** | the table itself, `IDEM#`, `HOLD#` | the platform and the claim transaction |
| **Kinjal** | `HUB#`, `STOCK#`, `LEDGER#` | everything sitting at a collection point |
| **Parth** | `SHELTER#`, `REQ#` | everything a shelter asks for |
| **Aaryaa** | `VOL#`, `RUN#`, `packages/ui` | everything a volunteer touches |

This rule decides the cases that span two people: `confirmDelivery` writes
`REQ#.deliveredQty`, so it is **Parth's**, even though Aaryaa builds the screen that calls
it. The drift table reads `LEDGER#`, so **Kinjal** both replays it and renders it.

**The one deliberate exception.** `claimBundle` writes `HUB#/BUNDLE#`, `HUB#/STOCK#`,
`SHELTER#/REQ#`, `VOL#/RUN#` and `LEDGER#` in a single transaction — it crosses every
prefix, by design, because that atomicity *is* the answer to the hard part. So the rule is
stated precisely:

> **Exactly one function may write across prefixes, and Shikhar owns it. Every other write
> touches one prefix and belongs to that prefix's owner.**

That is why the claim transaction sits with the platform owner rather than being split four
ways, and why nobody else may introduce a second multi-prefix transaction without moving it
into `claim-bundle/` or getting Shikhar's review. A second cross-prefix writer is how two
people end up with conflicting invariants on the same item.

Each member holds **six deliverables** for the 19 Dec deadline (§0): one Day-0 foundation,
a share of the Lambdas, a share of the screens, and one fixture slice. **Item 1 is the only
thing anyone else waits on** — all four land on the evening of 17 Dec.

### Shikhar — Contention Core, Auth & Platform

1. **17 Dec:** one shared sandbox — Amplify init, Cognito email auth + `role` attribute,
   `amplify/data/resource.ts` conforming to `types.ts`, **PROVISIONED 25/25 pinned**.
2. `claimBundle` — the 5-item transaction and its cancellation-reason → typed-error mapping.
3. Idempotency wrapper, applied to `claimBundle`.
4. Auth / role entry screen.
5. `scripts/race.ts` — 10-way contention harness.
6. **Fixture slice:** bundles in `AVAILABLE` and `CLAIMED`, plus `IDEM#` replay rows.
   Then: `prod` deploy + free-tier check.

*Independent because:* claims run against fixture bundles and fixture requests from hour one,
never against Kinjal's or Parth's code.

### Kinjal — Hub & Inventory

1. **17 Dec:** `packages/fixtures` loader with `--only=` slicing + `scripts/reset.ts`.
2. Intake screen: fast keypad entry, category chips.
3. `createDonationIntake`.
4. Stock board: per-category bars + low-stock / over-stock warnings
   (*"you have 310 blankets and 4 jackets — ask donors for jackets"*).
5. Bundle builder + `createBundle` + bundle codes.
6. **Fixture slice:** hubs, stock rows, bundle contents, ledger history.
   Then: activity feed rendering ledger events.

*Independent because:* intake creates its own data from nothing — it has no upstream.

### Parth — Shelter & Requests

1. **17 Dec:** `packages/domain/types.ts` + `errors.ts` — the hand-written contract everyone
   codes against. One sitting, no AWS, no deploy.
2. Request composer (priority + `neededBy`) and the open-needs list.
3. `createRequest`.
4. `amendRequest` — version bump + item-level diff event.
5. `confirmDelivery` — writes `REQ#.deliveredQty` + the variance event.
6. **Fixture slice:** requests in `OPEN`/`PARTIAL`/`AMENDED`.
   Then: `matchList` — category filter + distance sort, plus `onRequestAmended`.

*Independent because:* the diff logic is a pure function testable with zero AWS, and
`confirmDelivery` runs against fixture runs rather than Aaryaa's screens.

### Aaryaa — Volunteer PWA & Interface System

1. **17 Dec:** `packages/ui` v0 — tokens, Button, Card, StatusPill, Input, plus the app
   shell. Five components and a layout, nothing more; three people build on it.
2. Volunteer board: available bundles + `onBundleChanged`.
3. Claim action + lost-claim recovery UI (`ALREADY_CLAIMED` → ranked alternatives).
4. Claimed-pickups / run view.
5. **Amendment Card** + accept/decline.
6. **Fixture slice:** volunteers and runs in every status.
   Then: confirm-delivery screen (quantities only) + `startRun`.

*Independent because:* every screen renders from a fixture run in the matching status, so
none of them waits on a real claim having happened.

### Shared duties

| Duty | Owner | Backup |
| --- | --- | --- |
| `prod` deploy | Shikhar | Kinjal |
| Free-tier pre-release check (§16) | Shikhar | Parth |
| Seed data realism + `reset.ts` | Kinjal | Shikhar |
| README + architecture doc | Kinjal | Shikhar |
| Unit tests in `packages/domain` | Parth | Aaryaa |
| Design tokens + accessibility pass | Aaryaa | Kinjal |

**Pairing rule:** W8 (amendments) and `confirmDelivery` both cross the Parth/Aaryaa
boundary. They pair for one 3-hour block on Day 4 covering both, rather than integrating at
the end.

### What remains coupled, honestly

Four Day-0 foundations and one irreducible pairing. Nothing else.

| Dependency | Who waits | Why it is survivable |
| --- | --- | --- |
| `types.ts` + `errors.ts` (Parth) | everyone | Hand-written TS, one sitting, no AWS. Nobody waits on a deploy. |
| `packages/ui` v0 (Aaryaa) | Shikhar, Kinjal, Parth | Five components. Until it lands, others use plain HTML with the token CSS variables — never hand-rolled components that get torn out later. |
| Fixture loader (Kinjal) | everyone | `--only=` means a missing slice never blocks; each person writes their own slice in parallel. |
| Schema deploy (Shikhar) | real integration only | Mocked and fixture work proceeds without it; `types.ts` is the contract, the schema merely conforms. |
| **Amendment: `amendRequest` ↔ Amendment Card** | Parth + Aaryaa | Irreducible — one feature spanning a Lambda and a card. Handled by the 19 Dec morning pairing block, not by a handoff. |

All four foundations are **item 1 on their owner's list** and all four land on Day 0. After
that morning, the four workstreams run in parallel for six days with one scheduled pairing.

**The honest limit:** full-chain behaviour — intake → bundle → request → claim → run →
deliver → audit on real data — cannot be verified by anyone working alone. That is what the
golden-path checkpoints in §10 are for. Independence buys parallel *building*; it does not
remove the need to *integrate*.

---

## 10. Timeline

Scope-locked to the 19 Dec deadline (§0). **★ is non-negotiable** — every ★ row must ship.
Unstarred work is already the first thing to drop.

| Slot | Shikhar | Kinjal | Parth | Aaryaa |
| --- | --- | --- | --- | --- |
| **17 Dec 20:00–24:00** | ★ **Shared sandbox: Amplify + Cognito + schema + 25/25** | ★ **Fixture loader + `reset.ts`** | ★ **`types.ts` + `errors.ts`** | ★ **`ui` v0 + app shell** |
| **18 Dec 09:00–13:00** | ★ `claimBundle` transaction + typed errors | ★ Intake screen + `createDonationIntake` | ★ Request composer + `createRequest` | ★ Volunteer board + `onBundleChanged` |
| **18 Dec 14:00–19:00** | ★ Idempotency wrapper + `race.ts` | ★ Stock board + fixture slice | ★ Fixture slice + open-needs list | ★ Claim action + lost-claim recovery UI |
| **18 Dec 20:00–21:30** | **★ GOLDEN PATH — thin chain on real data, all four present** ||||
| **18 Dec 21:30–23:00** | Fix whatever the checkpoint broke — everyone ||||
| **19 Dec 09:00–13:00** | ★ Auth / role entry screen | ★ Bundle builder + `createBundle` | ★ `amendRequest` + `confirmDelivery` *(pair)* | ★ Amendment Card + confirm-delivery screen *(pair)* |
| **19 Dec 13:00–15:00** | ★ `race.ts` 10-way, free-tier check | ★ Activity feed from ledger events | ★ `matchList` + `onRequestAmended` | ★ `startRun` + polish pass |
| **19 Dec 15:00–16:00** | **★ FREEZE · final `prod` deploy · smoke test** ||||
| **19 Dec 16:00–18:00** | Buffer · README · `[v2]` list written up ||||

### The golden path — 18 Dec, 20:00

The one thing nobody can verify alone. A **scheduled 90-minute block with all four present**,
not a handoff; each person owns one link, run in order on the shared sandbox:

`createDonationIntake` (Kinjal) → `createBundle` (Kinjal) → `createRequest` (Parth) →
**`claimBundle`** (Shikhar) → a `RUN#` exists and renders (Aaryaa).

Then immediately: two browsers claim the same bundle at once — one wins, one gets
`ALREADY_CLAIMED` with alternatives.

**If this fails, cut from the `[v2]` list in §0 — never move the checkpoint.** The amendment
chain is verified at the end of the 19 Dec morning block, with the same four-person rule.

**Freeze rule:** no merges after 19 Dec 15:00 except a break in the golden path.

---

## 11. Scope guardrails — what we are deliberately NOT building

- No donor-facing app or donation scheduling.
- No payments, no tax receipts.
- No real-time GPS breadcrumbing of volunteers (privacy + scope). Stop-level status only.
- No ML routing or demand forecasting. The scorer is a readable formula on purpose.
- No native mobile app. Installable PWA only.
- No multi-city tenancy. One city, four hubs, six shelters.
- No SMS/OTP flows. Cognito email login.
- Offline mutation queue (IndexedDB) is explicitly a stretch item and the first thing cut.

---

## 12. Risks

| Risk | Likelihood | Mitigation |
| --- | --- | --- |
| Amplify Gen 2 sandbox deploy fails on Node 23 (this machine has v23.3.0) | **High** | **Pin Node 20 LTS** (`nvm install 20 && nvm use 20`, commit `.nvmrc`). CDK dependencies lag new Node majors. |
| **One shared sandbox: Shikhar's schema edit breaks three people mid-build** | **High** | Schema frozen the night of 17 Dec. After that, any change is announced in the group and paired with a `types.ts` change first — `types.ts` is the contract, so a break shows up as a compile error, not a runtime mystery. |
| Everyone waits on one sandbox being up | Medium | Fixtures + `types.ts` mean local work continues while it redeploys; only integration blocks. |
| Amplify Gen 2 silently creates on-demand tables → off free tier | High | Billing mode pinned to PROVISIONED in `data/resource.ts`, verified in the console on Day 1 and in the Day-6 check. |
| Subscriptions not firing → the board looks static | Medium | Build a 3s polling fallback behind a flag on Day 3. Never debug sockets at 2am. |
| CloudWatch Logs quietly eats the 5 GB/month ingest allowance | Medium | Retention 1 day in sandboxes, 7 in `prod`; `LOG_LEVEL=warn` outside `prod`; never log full event payloads in the sweeper. |
| Transaction logic lands late and blocks everyone | Medium | The error contract exists before the Lambda does; three people build against mocks from Day 1. |
| The amendment flow is too complex to finish | Medium | MVP = "accept new plan / keep original" only. The redirect engine is Day 5 and droppable. |
| Scope creep into donor apps / ML | Medium | §11 is pinned in the repo. New ideas go to `NICE_TO_HAVE.md`, not into Day 4. |
| Someone opens accounts and joins an AWS Organization | Low | **Irreversible** — it converts a Free plan to Paid. One account, four IAM users. Nobody creates an Organization. |

---

## 13. Definition of done

A feature is done when:

1. It writes a ledger event (if it changes state).
2. Its failure path renders a specific recovery UI, not a generic toast — and the code it
   returns is one of the seven in `errors.ts` (§6).
3. It appears correctly on a *second* browser within 2 seconds.
4. `scripts/reset.ts` → run the flow → the §5 stock invariant still holds.
5. If it touches bundle state: it survives `scripts/race.ts`, and `claimBundle` additionally
   returns the original result on a replayed `idempotencyKey`.
6. It adds no paid AWS resource (§16).

**The bar for 19 Dec:** every ★ row in §10, with the golden path green. Not every item here
needs a `[v2]`-grade finish — a working claim with an ugly screen beats a beautiful screen
with a race condition.

---

## 14. Day 0 checklist

**One AWS account (Shikhar's), four IAM users.** Not four accounts, not an Organization.

### One shared sandbox, one region

v1 runs on **a single sandbox in `ap-south-1` (Mumbai)**, deployed by Shikhar. The 25 WCU /
25 RCU allowance is per region per account, so one sandbox uses one allowance and stays free.

**Shikhar only, 17 Dec evening:**

```bash
nvm install 20 && nvm use 20
node -v                       # must print v20.x — NOT v23

npm create amplify@latest -- --name blanket-run
cd blanket-run
export AWS_REGION=ap-south-1
npx ampx sandbox              # keep it running; this is the team's backend

npm i -D vitest @types/node
git init && git branch -M main
git checkout -b prod          # Shikhar only deploys this one
```

**Everyone else:** clone, `npm i`, and point at the shared backend with the
`amplify_outputs.json` Shikhar commits. **Do not run `ampx sandbox`** — you do not need a
backend of your own, and a second one splits the capacity allowance.

> `[v2]` — per-developer sandboxes in four separate regions (`us-east-1`, `us-east-2`,
> `eu-west-1`, `ap-southeast-2`), each with its own 25/25 allowance, so people can deploy
> schema changes independently. Right for a longer build, not for 48 hours.

Leaflet is **not** installed in v1 (the map is `[v2]`).

### Cost guardrails, set once, on Day 0

```bash
# 1. Zero-spend budget — AWS gives two budgets free. This is the real safety net.
aws budgets create-budget --account-id <id> \
  --budget '{"BudgetName":"blanket-run-zero","BudgetLimit":{"Amount":"1","Unit":"USD"},
             "TimeUnit":"MONTHLY","BudgetType":"COST"}' \
  --notifications-with-subscribers '[{"Notification":{"NotificationType":"ACTUAL",
    "ComparisonOperator":"GREATER_THAN","Threshold":1,"ThresholdType":"ABSOLUTE_VALUE"},
    "Subscribers":[{"SubscriptionType":"EMAIL","Address":"<team email>"}]}]'

# 2. Billing alerts on in the console, and Free Tier usage alerts enabled.
# 3. Log retention — run after the first sandbox deploy, repeat if new functions appear.
for g in $(aws logs describe-log-groups --query 'logGroups[?contains(logGroupName,`blanket`)].logGroupName' --output text); do
  aws logs put-retention-policy --log-group-name "$g" --retention-in-days 1
done
```

**Shikhar runs `npx ampx sandbox delete` once the hack is over** — an idle sandbox holds a
Cognito pool, an AppSync API and a provisioned DynamoDB table against the allowance while
doing nothing. Keep it alive for the duration; it is the team's only backend.

Branch convention: `feat/<area>-<thing>` → PR into `main` → squash merge.
`prod` is cut from `main` by Shikhar only.
Areas: `core`, `hub`, `shelter`, `volunteer`, `ui`.

---

## 15. First commits (so Day 1 starts with code, not debate)

| # | Commit | Owner |
| --- | --- | --- |
| 1 | `feat(domain): types.ts + errors.ts — the hand-written contract` | Parth |
| 2 | `feat(ui): design tokens, Button, Card, StatusPill, Input` | Aaryaa |
| 3 | `feat(fixtures): loader with --only slicing, reset script` | Kinjal |
| 4 | `feat(core): amplify init, auth with 4 cognito groups` | Shikhar |
| 5 | `feat(core): single-table schema conforming to types.ts, PROVISIONED 25/25` | Shikhar |
| 6 | `feat(core): idempotency middleware` | Shikhar |

**Commits 1–3 are the decouplers and they come first** — the contract, the component kit and
the fixture loader, none of which need AWS to exist. They are deliberately the work of three
different people so they land in parallel on Day 0 morning. Once they are on `main`, all four
workstreams are independent; commits 4–6 then unblock real integration rather than gating
anyone's local work.

---

## 16. The free-tier budget

**Target: $0.00, with the signup credit untouched as a buffer we never plan to spend.**

AWS accounts opened since 15 July 2025 no longer get the old 12-month free tier. They get a
**Free plan** — $100 credit at signup, up to $100 more for completing activities, ending
after 6 months or when credits run out — plus **30+ always-free services with no expiry**.
Our entire stack sits in that always-free set, so the credit is pure headroom.

| Service | Always free? | Allowance | Projected use | Margin |
| --- | --- | --- | --- | --- |
| **Lambda** | ✅ no expiry | 1M requests + 400k GB-s / month | ~60k requests, ~15k GB-s | 16× |
| **DynamoDB** | ✅ no expiry | 25 GB · 25 WCU · 25 RCU *(provisioned only)* | <1 GB; 25/25 pinned, see §5 | fits exactly |
| **CloudWatch** | ✅ no expiry | 5 GB log ingest, 10 metrics, 10 alarms | ~300 MB with retention capped | 16× |
| **Cognito** | ✅ allowance | tens of thousands of MAUs | ~20 accounts | vast |
| **AppSync** | credit-backed | 250k ops · 250k updates · 600k conn-min | ~60k ops, ~2k conn-min | 4×+ |
| **Amplify Hosting** | ✅ Basic plan, no time limit | 1 app, static + SSR build minutes | 1 app, ~200 build minutes | fine |
| **S3** (delivery photos) | credit-backed | 5 GB | ~20 MB compressed | 250× |
| **EventBridge** | ✅ effectively | ~14M scheduler invocations | **0 in v1 — no crons** | n/a |
| **S3** | credit-backed | 5 GB | **0 in v1 — no photo upload** | n/a |
| **Data transfer out** | ✅ allowance | 100 GB / month | well under 1 GB | vast |

**Not used, and that is the point:** NAT Gateway (~$32/mo each), any VPC, DynamoDB Streams,
SNS/SMS, Amazon Location Service, Cognito threat protection, WAF, RDS, EC2, Fargate.

### The five rules that keep it at $0

1. **PROVISIONED 25/25, never on-demand.** Amplify Gen 2 defaults to on-demand — override it.
2. **One GSI.** Indexes multiply write capacity; the allowance is shared with the base table.
3. **One shared sandbox** in `ap-south-1` — nobody else runs `ampx sandbox` (§14).
4. **Log retention 1 day**, `LOG_LEVEL=warn`, and never log full event payloads.
5. **`ampx sandbox delete` once the hack is over.**

### Does the free-tier constraint weaken the build?

No. Checked against the problem statement:

| PS requirement | Still satisfied? |
| --- | --- |
| Uses Amplify | ✅ Gen 2 backend (`defineData`/`defineAuth`/`defineFunction`). Hosting is NOT deployed — the rules do not require a live URL, and Amplify Hosting's free tier is the 12-month one, not always-free (§16 rule 6). |
| Uses Lambda | ✅ all six transactional mutations. The crons this row used to mention are `[v2]`; none are deployed. |
| Uses DynamoDB | ✅ single table, with cleaner key design than the original sketch |
| Show what each collection point has | ✅ Hub console |
| Show what nearby shelters asked for | ✅ Shelter console + live board |
| Show which pickups volunteers claimed | ✅ Run tracker |
| **Hard part: two volunteers claim the same bundle** | ✅ `TransactWriteItems` + condition expressions — **untouched** |
| **Hard part: needs change mid-route** | ✅ request versioning + amendment card — **untouched** |

Everything the constraint removed was decoration: a geohash index unnecessary for six
shelters, a routing API where straight-line distance is honest, SMS when the app already
holds a live subscription, and Streams that nothing consumed. The mechanism that answers the
hard part — atomic conditional transactions over a single DynamoDB table — is *cheaper* in
the constrained design, because there are three fewer indexes to write to.
