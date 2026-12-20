# Blanket Run

Winter relief logistics for Delhi NCR. Collection points hold donated blankets and jackets,
shelters post what they are short of, volunteers drive between them. One shared picture of
the city, and one screen that answers the question a volunteer actually has at 9pm: *what
can I pick up right now, and is it still there?*

[Live site](https://main.d2c6lmokmarfkc.amplifyapp.com) · [Submission writeup](SUBMISSION.md) ·
[Drive it by hand](docs/RUNBOOK.md) · [Design document](MASTER_PLAN.md) ·
Built for Winter Hacks 2026, WeMakeDevs with AWS Builder Center, 17–20 December 2026

![The volunteer board after losing a race: the card names who claimed it first, says nothing was taken, and offers three claimable alternatives — and below it, a bundle too big for the shelter's remaining need, offered as "Take 40"](docs/screenshots/board-race-loser.png)

The brief's hard requirement is not CRUD. It is **keeping stock accurate when two
volunteers claim the same bundle, or a shelter's needs change mid-route.** Those are
concurrency problems, so the entire system is built around one atomic DynamoDB
transaction, and every screen is designed around what that transaction is allowed to
refuse. Everything else — the stock board, the bundle builder, the activity feed — exists
to make that transaction's inputs and outputs legible.

**Fastest look:** open the live site and sign in as a volunteer. No setup, no account to
create; the four test identities are listed in
[SUBMISSION.md](SUBMISSION.md#running-it).

**Local, no AWS account:** `npm install`, then `npm run race` — ten volunteers claim one
bundle against an in-memory store that evaluates the *real* condition-expression strings.
Exactly one wins. Nothing is mocked except the network.

## What it does

Three consoles over one live table.

- **Hub console** — intake (with a `WORN` grade that is recorded but never enters
  dispatchable stock), a live stock board that shows loose / bundled / in-transit per SKU
  and flags what is short against open needs, a bundle builder, and an append-only
  activity feed.
- **Shelter console** — post a need with a priority and a deadline, watch requested /
  committed / delivered move, and amend a live request with the change described item by
  item.
- **Volunteer PWA** — the board of claimable bundles ranked by category coverage then
  distance, one-tap claim, a run sheet with real pickup and drop addresses, the Amendment
  Card, and confirm-delivery with the quantities actually handed over.

![The hub stock board: per-SKU loose/bundled/in-transit bars, with "Ask donors for these" naming the two SKUs that are short against open needs](docs/screenshots/hub-stock.png)

## The hard part

### 1. Two volunteers claim the same bundle

One `TransactWriteItems` — the bundle, the shelter's request, **one stock item per SKU**,
the run, and a ledger event — each carrying its own `ConditionExpression`. No lock table,
no lease, nothing to get stuck when a phone dies in a tunnel.

DynamoDB cancels the whole transaction and returns a positional `CancellationReasons`
array, so **the index of the cancelled item is the error code**:

| Item | Condition | What the volunteer is told |
| --- | --- | --- |
| `[0]` bundle | `status = AVAILABLE AND version = :expected` | `ALREADY_CLAIMED` |
| `[1]` request | `version = :expected AND committedQty <= :max AND status = OPEN` | `REQUEST_CHANGED` |
| `[2..N+1]` stock, one per SKU | `allocated >= :thatLinesQty` | `INSUFFICIENT_STOCK` |
| `[N+2]` run | `attribute_not_exists(PK)` | `RUN_ALREADY_EXISTS` |
| `[N+3]` ledger | unconditional | — |

That mapping is why the loser never sees "something went wrong". They see **who** won,
**when**, that nothing was taken from them, and up to three alternative bundles ranked by
distance from the shelter — each claimable in one tap. Losing a race is a designed state,
not an error toast. It is the screenshot at the top of this page.

Two details that cost real debugging and are worth naming:

- Under a ten-way race, roughly a third of losers come back as `TransactionConflict`
  rather than `ConditionalCheckFailed`. DynamoDB cancels against an in-flight transaction
  *before* evaluating conditions, so those carry no failed index — mapping them
  positionally would mislabel them. They are retried, not guessed at.
- **Throttles are separated from lost races entirely.** A capacity problem reported as
  "someone beat you" is a lie, so the race harness prints throttles on their own line,
  labelled `(capacity, NOT a lost race)`. No result is ever ambiguous.

→ [`amplify/functions/claim-bundle/transaction.ts`](amplify/functions/claim-bundle/transaction.ts)

### 2. The shelter's need changes mid-route

Every request carries a monotonic `version`. `amendRequest` bumps it on every edit, which
makes any in-flight claim fail item `[1]` as `REQUEST_CHANGED`. The diff is computed
server-side and stored on the item, so the card, the live subscription and the audit trail
cannot disagree with each other.

The volunteer gets an **Amendment Card** naming the actual change — `+6 jacket (child),
0 → 6` — not "this request was updated", and accepts or declines. Nobody is silently
rerouted while driving.

An amendment that would cut a request below what is already in a van is **refused**, with
the number already on the road named in the refusal, because goods in transit are a fact
that an edit may not pretend away.

![The Amendment Card on a live run: "S-YAMUNA-PUSHTA changed what they need", +6 jacket (child), with Accept the new list / Keep the original](docs/screenshots/amendment-card.png)

### 3. A bundle holds more than one kind of thing

The claim writes one conditional stock `Update` **per SKU**, so a bundle of 20 blankets and
10 jackets moves 20 and 10 — not 30 off whichever line happened to be first. This was a
real defect found by an end-to-end audit on 19 December: a multi-SKU bundle debited one SKU
for the whole bundle's quantity, corrupting a second bundle's allocation and making its
delivery impossible.

### 4. A bundle bigger than the need is not a dead end

The board offers **Take N**: `splitBundle` carves a correctly-sized bundle off the
original, the volunteer claims that one, and the remainder stays on the board for someone
else.

The split is interesting because of what it does **not** do — it moves no stock at all.
Both halves are already `allocated` at the same hub, so the invariant below is preserved
by construction rather than by arithmetic, and there is no partial failure to unwind. The
proven claim transaction was not touched: a bundle is still claimed whole, and splitting
is a separate mutation that produces a correctly-sized bundle first.

→ [`amplify/functions/split-bundle/transaction.ts`](amplify/functions/split-bundle/transaction.ts)

### 5. "Claimed" is not "collected"

A run moves through `CLAIMED` → `IN_PROGRESS` → `DELIVERED`, and the first distinction
earns its keep. A claim makes the bundle yours; **starting the run** says you have it in
the vehicle; a delivery says what you handed over. That is what lets a hub tell a bundle
that is spoken for from one that has actually left the floor — and it means a volunteer can
never confirm a delivery of goods still sitting at the hub. Run status lives *in the sort
key* (`RUN#<status>#<runId>`), so a status change is a Delete plus a Put inside one
transaction, never an Update.

### The invariant, and why it is provable

Stock lives in exactly one of `available`, `allocated`, `committed`, or
delivered-and-gone. Every movement is a conditional delta — never `SET stock = x` — and
every state change writes a ledger event in the same transaction. So:

```
available + allocated + committed + Σ(DELIVERED) == Σ(INTAKE)    per SKU, per hub
```

`npm run golden` asserts this against the deployed table rather than by eye, end to end
across intake → bundle → request → claim → start → amend → deliver → split. A short
delivery is recorded as a **variance** with the remainder returned to the hub, never
silently reconciled.

## 60-second quickstart

Prerequisites: **Node 20 LTS** (`.nvmrc` pins it; Amplify Gen 2 and CDK lag new Node
majors). An AWS account is needed only for the last section. The commands are identical in
PowerShell and bash.

```bash
nvm use 20
npm install

npm run race     # 10 volunteers, 1 bundle, 14 assertions. No AWS, no network.
npm test         # 73 tests: the contention core, the split rules, the amendment diff, the seed data
npm run dev      # http://localhost:5173
```

Without a backend the app runs in **fixture mode** against `packages/fixtures`, which is
how four people built screens in parallel while the backend was down. With
`amplify_outputs.json` present — it is committed — `npm run dev` talks to the real
deployed backend instead.

### The checks that need the deployed backend

Each suite really claims and delivers, so it **spends the seeded world**. Reseed between
them, or the next one starts against a world the last one already used up and fails with
`INSUFFICIENT_STOCK`:

```bash
npm run reset && npm run seed
npm run golden                  # 49 assertions, intake → … → deliver → split, incl. the invariant

npm run reset && npm run seed
npm run race -- --mode=lambda   # the same race through real DynamoDB isolation

npm run reset && npm run seed
npm run edge                    # 60 boundary conditions, each asserting a TYPED code

npm run reset && npm run seed
npm run live                    # both live subscriptions, in two real browsers

npm run reset && npm run seed
npm run e2e                     # every screen at phone + desktop width, then a two-browser race
```

`npm run live` and `npm run e2e` drive a real browser against `npm run dev`, so start that
in another terminal first, and create the Cognito test identities once with
`npm run e2e:users` (removed again by `npm run e2e:teardown`).

`npm run edge` is the suite that earns its keep: a mistyped hub id, a quantity the bundle
does not hold, an amendment that would strip goods already in a van, the same delivery
confirmed twice — each asserting a **specific** one of the seven error codes rather than
merely "it failed", because every recovery screen keys off that code. It runs in its own
city partition, so its wreckage can never appear on the demo board.

`npm run e2e` is the one we are proudest of as a check: it screenshots all four roles,
collects console errors and horizontal overflow, drives a split through the UI and asserts
the run sheet carries the *split* quantity, and fails if the losing volunteer is not told
who won or is offered no alternatives.

## What is verified

Every row is a command in this repository, run on commit `b82d11c` against the deployed
backend, with the number it printed. Nothing in this table is an estimate.

| Check | Result |
| --- | --- |
| `npm test` | 73 pass, 5 files — 20 claim, 20 split, 16 fixtures, 10 amendment, 7 split-plan |
| `npm run typecheck` and `tsc -p amplify/tsconfig.json` | both clean |
| `npm run race` (no AWS) | 14 assertions pass; 10 transactions, 9 cancelled, 68 gets, 9 queries |
| `npm run race -- --mode=lambda` | same result through real DynamoDB isolation: 1 winner, 9 typed losers |
| `npm run golden` | **49/49**, including the per-SKU invariant and both graded requirements |
| `npm run edge` | **60/60** boundary cases, each asserting a specific error code |
| `npm run live` | both AppSync subscriptions observed in two real browsers |
| `npm run e2e` | 22 screenshots, no console errors, no horizontal overflow, no untold loser |
| `npm run build` | clean in 20.0 s — 520.88 kB JS (156.46 kB gzipped), 17.69 kB CSS (4.35 kB) |
| deployed bundle vs local build | identical asset hash, `index-CZOR7H6h.js` |
| `GET https://main.d2c6lmokmarfkc.amplifyapp.com/` | `200`; the deep link `/volunteer/board` also `200`, so the SPA rewrite is live |
| `aws dynamodb describe-table` | PROVISIONED 15 RCU / 15 WCU, **one** GSI at 10/10, 74 items, 17,489 bytes |
| `aws logs describe-log-groups` | all 10 log groups at **1-day** retention |
| `aws lambda list-functions` | 8 application functions (plus 2 CDK-internal) |
| `aws budgets describe-budgets` | `blanket-run-zero`, limit **1.0 USD** |
| `amplify_outputs.json` | `unauthenticated_identities_enabled: false` — no guest access |

## Built on AWS

Everything runs inside the always-free allowance, in one shared sandbox in `ap-south-1`.

| Service | What it does here |
| --- | --- |
| **AWS Amplify (Gen 2)** | The whole backend definition — `defineAuth`, `defineData`, `defineFunction` — plus raw CDK for the table. |
| **AWS Lambda** | Eight functions. Every state-changing mutation is a Lambda, because the invariant has to be enforced server-side: `claimBundle`, `splitBundle`, `createDonationIntake`, `createBundle`, `createRequest`, `amendRequest`, `startRun`, `confirmDelivery`. |
| **Amazon DynamoDB** | **One** table, **one** GSI. The contention core is `TransactWriteItems` with per-item condition expressions. |
| **AWS AppSync** | GraphQL API. Reads are JS resolvers straight onto DynamoDB with no Lambda hop; mutations are the Lambdas above. Two subscriptions push state to open screens: `onBundleChanged` (on `claimBundle`) clears a claimed bundle off every volunteer's board, and `onRequestAmended` (on `amendRequest`) raises the Amendment Card on a driver's run sheet. |
| **Amazon Cognito** | Email sign-in with a `custom:role` attribute that routes one entry screen into the right console. Guest identities disabled. |
| **Amazon CloudWatch** | Lambda logs, pinned to 1-day retention. |

### Single-table design

We deliberately did **not** use `a.model()`, because it creates one table per model and the
brief's hard part is a transaction *across* bundles, requests, stock, runs and the ledger.
That has to be one table.

| Entity | PK | SK |
| --- | --- | --- |
| Hub / Shelter / Volunteer | `HUB#<id>` · `SHELTER#<id>` · `VOL#<id>` | `META` |
| Stock, per SKU | `HUB#<id>` | `STOCK#<category>#<size>` |
| Bundle | `HUB#<id>` | `BUNDLE#<id>` |
| Request | `SHELTER#<id>` | `REQ#<id>` |
| Run | `VOL#<id>` | `RUN#<status>#<id>` |
| Ledger event | `LEDGER#<hubId>` | `<iso8601>#<eventId>` |
| Idempotency record | `IDEM#<key>` | `RESULT` (24-hour TTL) |

The single index is `GSI1PK = STATUS#<status>#<city>`. A claimed bundle **leaves** the
board by changing partition, which is why it disappears from every open volunteer board
without a refresh. Hub and shelter `META` rows also ride GSI1 as `ORG#HUB#<city>`, so
"list the hubs" is a Query on a partition: **there is not one Scan in the application.**

### Idempotency

Volunteers are on two bars of signal in a basement. `claimBundle` carries a client-derived
`idempotencyKey` behind a three-state gate (absent → `IN_PROGRESS` → `DONE`), and `runId`
is derived from that key by SHA-256 — so a retry that somehow slips past the gate collides
on transaction item `[N+2]` instead of quietly creating a second run.

### $0 as a design constraint

The table is **PROVISIONED 15/15 with the GSI at 10/10** — exactly the 25/25 always-free
allowance, shared between them, never on-demand. One GSI, not three. No VPC, no NAT
gateway, no Streams, no point-in-time recovery, no SMS, no maps API. A `$1` budget alarm
and 1-day log retention are configured.

The constraint removed only decoration. The mechanism that answers the hard part is
*cheaper* in the constrained design than it would have been otherwise.

## Security posture

This is a hackathon demo with shared test accounts, and that is a decision rather than an
oversight. Stated here so nobody has to find it themselves:

- **Authorization is by role attribute, routed client-side.** Cognito groups with
  per-operation rules are designed and not built, so **any authenticated user can call any
  mutation**. Fine for one trusted team; not fine for production. This is the first thing
  we would build next.
- **The four test accounts are public to anyone with the repository.** They are disposable
  identities on a sandbox Cognito pool, created by `npm run e2e:users` and destroyed by
  `npm run e2e:teardown`, holding nothing of value. The sign-up form on the live site is
  also open, so anyone with the link can create an account against that pool.
- **Guest access is off.** `unauthenticated_identities_enabled` is `false`, and the AppSync
  default authorization mode is Cognito user pools — an unauthenticated call cannot reach
  the API at all.
- **No secret is in the bundle or the history.** `amplify_outputs.json` is committed on
  purpose: it carries only public client configuration (pool id, API URL, region). No key,
  no token.
- **25 WCU will throttle a sustained burst.** That is the free allowance, chosen
  deliberately, and the race harness reports throttles separately so the result is never
  mistaken for a lost race.
- **The ledger is append-only by convention, not by permission.** Application code only
  ever appends to it, but all eight Lambdas share one table-level read/write grant, so
  nothing at the IAM level would stop one from rewriting history.

## Honest limitations

Named rather than hidden, because a reviewer will find them:

- **A partially-delivered request cannot take a second bundle.** Its status leaves `OPEN`
  and nothing returns it. The redirect engine that would fix this is designed, not built.
- **No holds.** v1 claims directly from `AVAILABLE` — the tap *is* the claim. A 10-minute
  hold with a TTL sweeper was designed and deliberately cut, because DynamoDB TTL deletes
  lazily (up to 48 hours) and a correct 10-minute hold needs a conditional-read fallback
  anyway, meaning it gets built twice.
- **A claimed run cannot be given up.** `CANCELLED` is a declared run status that nothing
  writes: a volunteer who claims a bundle and then cannot drive has no way to release it,
  and the goods stay `committed` until someone edits the table. This is the gap we would
  close first after authorization.
- **Ledger replay and reconciliation are not built.** Events are written and shown as an
  activity feed, but the replay-and-compare arithmetic that would prove the counters
  against the ledger is deferred.
- **Distance is straight-line (haversine), not routed.** For six shelters in one city that
  is honest; claiming a routed ETA would not be, and a routing API is not free.
- **`matchList` ranking is computed client-side**, not in a Lambda or resolver. It does
  what the scoped-down plan asked — category coverage, then distance — but it is not
  server-authoritative.

## Data and provenance

There is no external data source and no live feed. Every hub, shelter, request and bundle
in this system is **declared seed data** in `packages/fixtures`, written by hand to be
state-complete — each slice exercises the states its owner's screens must render, including
the awkward ones (a partially-committed request, a bundle too big for the need it matches,
a `WORN` intake that must never become dispatchable).

Addresses are real Delhi NCR locations; the organisations, quantities and people are
invented. Nothing here is a meter reading, a government dataset or a scrape. The
coordinates feed a haversine distance only.

`npm run seed` writes exactly that world to the table and `npm run reset` removes it, so
every assertion in `npm run golden` and `npm run edge` runs against a known starting state
rather than whatever the last demo left behind.

The interface system in `packages/ui` began as a Google Stitch export; what we kept, what
we rejected and why is written up in [`docs/STITCH_NOTES.md`](docs/STITCH_NOTES.md).

## AI disclosure

- **Claude (Anthropic), via Claude Code** — used throughout: drafting the design document,
  implementing the Lambdas and the screens, and running an end-to-end audit on 19 December
  that found and fixed a real concurrency defect (the multi-SKU debit described above).
  AI-assisted commits are marked `Co-Authored-By` in the git history.
- **Google Stitch** — generated the first UI pass for the sign-in screen, which we then
  reviewed and changed.

No AI runs at runtime. There is no model in the request path, no inference in any Lambda,
and nothing on any screen is generated: every number shown is read from DynamoDB and every
sentence is written by code.

## Repository layout

| Path | What it holds |
| --- | --- |
| `amplify/` | the backend: `auth/`, `data/resource.ts` (the frozen schema), `backend.ts` (the CDK table), and `functions/` — eight Lambdas plus `shared/` |
| `amplify/functions/claim-bundle/` | `transaction.ts` (the submission), `core.ts` (typed errors and ranked alternatives), `idempotency.ts` (the three-state gate) |
| `packages/domain/` | the hand-written contract: `types.ts`, the seven codes in `errors.ts`, the key builders in `keys.ts` |
| `packages/fixtures/` | state-complete seed data, one slice per owner |
| `packages/ui/` | design tokens and components, from the Stitch export |
| `apps/web/` | React + Vite + Tailwind: one entry screen, three role-routed consoles, PWA manifest |
| `scripts/` | `race.ts`, `golden-path.ts`, `edge-cases.ts`, `seed.ts`, `reset.ts`, `e2e/` (Playwright) |
| `docs/` | `RUNBOOK.md` (drive it by hand), `DEMO_SCRIPT.md`, `STITCH_NOTES.md`, `screenshots/` |
| `SUBMISSION.md` | the hackathon writeup: problem, build, where AWS fits, what is real |
| `MASTER_PLAN.md` | the design document and the frozen contracts |

## Deploying

One shared sandbox in `ap-south-1`. Everyone else clones and uses the committed
`amplify_outputs.json` — a second sandbox would split the 25/25 capacity allowance in half
and take the project off $0.

```bash
nvm use 20
npx ampx sandbox --once
```

Deploying into **your own** AWS account needs one change: the table name is fixed as
`BlanketRun` in `amplify/backend.ts`, and DynamoDB requires table names to be unique per
account per region, so two people cannot deploy into the same account and region. Override
`BLANKET_RUN_TABLE_NAME` to do it anyway.

The frontend is served from Amplify Hosting at
<https://main.d2c6lmokmarfkc.amplifyapp.com> as a manually uploaded static bundle pointed
at that same sandbox. It is a snapshot, not a pipeline: there is no git connection, so a
code change reaches it only after another `npm run build` and upload. It creates no second
backend — one Cognito pool, one AppSync API, one DynamoDB table, shared with everything
above.

## Team

| | Owns every write to | Deliverables |
| --- | --- | --- |
| **Shikhar** | the table, `IDEM#` | platform, auth, the claim transaction |
| **Kinjal** | `HUB#`, `STOCK#`, `LEDGER#` | intake, stock board, bundles, activity feed |
| **Parth** | `SHELTER#`, `REQ#` | requests, amendments, delivery confirmation |
| **Aaryaa** | `VOL#`, `RUN#`, `packages/ui` | volunteer PWA, the interface system |

Exactly one function writes across key prefixes — `claimBundle` — because that atomicity
**is** the answer to the hard part.
