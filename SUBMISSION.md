# Blanket Run — Winter Hacks 2026 submission

**Problem statement:** Blanket Run · **Team:** Shikhar, Kinjal, Parth, Aaryaa
**Repository:** this one · **Demo video:** _add the YouTube link here before submitting_
**Live site:** <https://main.d2c6lmokmarfkc.amplifyapp.com> — sign in with any test account below

---

## The problem

The brief asks for a system that helps a volunteer group turn a pile of donated
blankets and jackets into useful deliveries — showing what each collection point has,
what nearby shelters have asked for, and which pickups volunteers have claimed. The
hard part it names is **keeping stock accurate when two volunteers claim the same
bundle, or a shelter's needs change mid-route**.

Today this runs on WhatsApp groups and a shared spreadsheet, and it fails in three
specific ways:

| What goes wrong | What it costs |
| --- | --- |
| Two volunteers drive to the same hub for the same bundle | A wasted trip and an angry volunteer |
| A shelter's need changes while someone is already driving | Wrong goods delivered, goods come back |
| Nobody knows real stock — the sheet is always stale | Over-collection of blankets, zero jackets |

So we did not treat this as CRUD with a nice UI. We treated **correctness under
contention** as the feature, and built everything else around it.

## What we built

Three consoles over one shared, live picture of the city.

- **Hub console** — intake (with a WORN grade that never enters dispatchable stock),
  a live stock board, a bundle builder, and an append-only activity feed.
- **Shelter console** — post a need with priority and deadline, see what is on the way,
  and amend a live request with the change described item by item.
- **Volunteer PWA** — the board of claimable bundles, one-tap claim, the run sheet with
  real pickup and drop addresses, the Amendment Card, and confirm-delivery with actual
  quantities.

A bundle that is bigger than what the shelter still needs is not a dead end. The board
offers **Take N**: `splitBundle` carves a correctly-sized bundle off, the volunteer claims
that, and the remainder stays on the board for someone else. The split is interesting
because of what it does *not* do — it moves no stock at all. Both halves are already
`allocated` at the same hub, so §5's invariant is preserved by construction rather than by
arithmetic, and there is no partial failure to recover from.

A run moves through three states, and the distinction earns its keep: a claim makes the
bundle yours, **starting the run** says you have it in the vehicle, and a delivery says what
you handed over. Keeping "claimed" apart from "collected" is what lets the hub tell a bundle
that is spoken for from one that has actually left the floor — and it means a volunteer can
never confirm a delivery of goods still sitting at the hub.

### How the two hard parts are actually solved

**1. Two volunteers claim the same bundle.** One `TransactWriteItems` — the bundle, the
shelter's request, one stock item per SKU, the run, and a ledger event — each with its
own `ConditionExpression`. No lock table, no lease, nothing to get stuck when a phone
dies in a tunnel. DynamoDB cancels the whole transaction and returns a positional
`CancellationReasons` array, and **the index of the cancelled item is the error code**:

| Item | Condition | Volunteer is told |
| --- | --- | --- |
| `[0]` bundle | `status = AVAILABLE AND version = :expected` | `ALREADY_CLAIMED` |
| `[1]` request | `version = :expected AND committedQty <= :max AND status = OPEN` | `REQUEST_CHANGED` |
| `[2..N+1]` stock | `allocated >= :thatLinesQty` | `INSUFFICIENT_STOCK` |
| `[N+2]` run | `attribute_not_exists(PK)` | `RUN_ALREADY_EXISTS` |
| `[N+3]` ledger | unconditional | — |

That mapping is why the loser never sees "something went wrong". They see
**"Priya claimed this first — they tapped Claim 3s ago. Nothing was taken from you"**,
and three ranked alternative bundles with distances, each claimable in one tap. Losing a
race is a designed state, not an error toast.

Two details that cost us real debugging and are worth naming. Under a ten-way race about
a third of the losers come back as `TransactionConflict` rather than
`ConditionalCheckFailed` — DynamoDB cancels against an in-flight transaction *before*
evaluating conditions, so those carry no failed index and mapping them positionally
would mislabel them. They are retried, not guessed at. And throttles are separated from
lost races entirely, because a capacity problem reported as "someone beat you" is a lie.

**2. The shelter's need changes mid-route.** Every request carries a monotonic `version`.
`amendRequest` bumps it on every edit, which makes any in-flight claim fail item `[1]` as
`REQUEST_CHANGED`. The diff is computed server-side and stored on the item, so the card,
the subscription and the audit trail cannot disagree. The volunteer gets an **Amendment
Card** showing `+10 blanket (child), newly asked for` — not "this request was updated" —
and accepts or declines. Nobody is silently rerouted while driving.

An amendment that would cut a request below what is already in a van is **refused**, with
the number already on the road, because goods in transit are a fact that an edit may not
pretend away.

### The invariant, and why we can prove it

Stock lives in exactly one of `available`, `allocated`, `committed`, or delivered-and-gone.
Every movement is a conditional delta — never `SET stock = x` — and every state change
writes a ledger event in the same transaction. So:

```
available + allocated + committed + Σ(DELIVERED) == Σ(INTAKE)   per SKU, per hub
```

`npm run golden` asserts that against the deployed table rather than by eye, end to end
across intake → bundle → request → claim → amend → deliver. A short delivery is recorded
as a **variance** with the remainder returned to the hub, never silently reconciled.

## Where AWS fits

Everything runs on AWS, inside the always-free allowance.

| Service | What it does here |
| --- | --- |
| **AWS Amplify (Gen 2)** | The whole backend definition — `defineAuth`, `defineData`, `defineFunction` — plus CDK for the table. One shared sandbox in `ap-south-1`. |
| **AWS Lambda** | Eight functions. Every mutation that changes state is a Lambda, because the invariant has to be enforced server-side: `claimBundle`, `createDonationIntake`, `createBundle`, `splitBundle`, `createRequest`, `amendRequest`, `startRun`, `confirmDelivery`. |
| **Amazon DynamoDB** | **One** table, **one** GSI. The contention core is `TransactWriteItems` with per-item condition expressions — this is the part that answers the brief's hard requirement. |
| **AWS AppSync** | GraphQL API. Reads are JS resolvers straight onto DynamoDB (no Lambda hop); mutations are the Lambdas above; two subscriptions push a claim to every open board. |
| **Amazon Cognito** | Email sign-in with a `custom:role` attribute that routes one entry screen into the right console. Guest identities are disabled. |
| **Amazon CloudWatch** | Lambda logs, pinned to 1-day retention. |

**Single-table design.** We deliberately did not use `a.model()`, because it creates one
table per model. The brief's hard part is a transaction *across* bundles, requests, stock,
runs and the ledger — that has to be one table. Keys are `HUB#/BUNDLE#`, `HUB#/STOCK#`,
`SHELTER#/REQ#`, `VOL#/RUN#`, `LEDGER#`, `IDEM#`, with `GSI1PK = STATUS#<status>#<city>`
so a claimed bundle leaves every volunteer's board by changing partition.

**Idempotency.** Volunteers are on two bars of signal in a basement. `claimBundle` carries
a client-derived `idempotencyKey` behind a three-state gate (absent → `IN_PROGRESS` → `DONE`),
and `runId` is derived from that key by SHA-256, so a retry that somehow slips past the gate
collides on transaction item `[N+2]` instead of quietly creating a second run.

**$0, as a design constraint.** The table is **PROVISIONED 15/15 with the GSI at 10/10** —
exactly the 25/25 always-free allowance, shared between them, never on-demand. One GSI, not
three. No VPC, no NAT gateway, no Streams, no point-in-time recovery, no SMS. A zero-spend
budget and 1-day log retention are configured. The constraint removed only decoration; the
mechanism that answers the hard part is *cheaper* in the constrained design.

## How to verify it yourself

No AWS account needed for the first two:

```bash
npm install
npm run race        # 10 volunteers claim one bundle against an in-memory store that
                    # evaluates the REAL condition-expression strings. Exactly one wins.
npm test            # 73 tests: contention core, the split rules, amendment diff, seed data
```

Against the deployed backend. **Each suite mutates the shared table, so reseed between
them** — `reset` clears it, `seed` rebuilds the world each suite asserts against:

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
npm run e2e                     # drives Chrome: every screen at phone + desktop width,
                                # then two signed-in volunteers race for one bundle
```

`npm run live` and `npm run e2e` drive a browser, so `npm run dev` needs to be running in
another terminal first.

`npm run e2e` is the one we are proudest of as a check: it screenshots all four roles,
collects console errors and horizontal overflow, and fails the build if the losing
volunteer is not told who won or is offered no alternatives.

**Current state:** golden path 49/49 · 60/60 edge cases · race 1 winner / 9 typed losers
both locally and through the deployed Lambda · both live subscriptions verified in real
browsers · browser check clean on both the dev server and the production bundle · 73 unit
tests · both typechecks clean.

## Running it

The site is deployed and open:

**<https://main.d2c6lmokmarfkc.amplifyapp.com>**

Sign in with any of the four test accounts; they are already provisioned and need no
email confirmation.

| Email | Lands in |
| --- | --- |
| `e2e-hub@blanketrun.test` | Hub console |
| `e2e-shelter@blanketrun.test` | Shelter console |
| `e2e-volunteer@blanketrun.test` | Volunteer app |
| `e2e-volunteer2@blanketrun.test` | Volunteer app, second identity for the race |

**Password for all four:** `E2e-Blanket!462245`

To try the two-volunteer race, open the last two accounts on two devices, or in a normal
and an incognito window, and claim the same bundle.

These are disposable test identities on a sandbox Cognito pool, created with
`npm run e2e:users` and removed with `npm run e2e:teardown`. They exist for reviewing this
submission and hold nothing of value.

The deployment is a static bundle on Amplify Hosting pointed at the **same** backend
everything else uses — one Cognito pool, one AppSync API, one DynamoDB table. There is no
second environment. `docs/RUNBOOK.md` covers driving it by hand, screen by screen.

This is a deliberate late departure from §16 of the plan, which budgeted for no hosting at
all on the grounds that its allowance is a 12-month one rather than always-free. We judged a
clickable URL worth more to a reviewer than that line of the budget. Nothing else about the
free-tier posture changed: the table is still provisioned at 25/25 and the $1 budget alarm
is still in place.

## Honest limitations

Named rather than hidden, because a reviewer will find them:

- **Authorization is by role attribute, routed client-side.** Cognito groups with
  per-operation rules are designed and not built. Any authenticated user can call any
  mutation. Fine for one trusted team; not fine for production.
- **A partially-delivered request cannot take a second bundle** — its status leaves `OPEN`
  and nothing returns it. The redirect engine that would fix this is designed, not built.
- **No holds.** v1 claims directly from `AVAILABLE`; the tap is the claim. A 10-minute hold
  with a TTL sweeper is designed and deliberately cut.
- **A claimed run cannot be given up.** `CANCELLED` is a declared run status and nothing
  writes it: a volunteer who claims a bundle and then cannot drive has no way to release it,
  and the goods stay in `committed` until someone edits the table. This is the gap we would
  close first.
- **Ledger replay / reconciliation is not built.** Events are written and shown as an
  activity feed; the replay-and-compare maths is deferred.
- **Distance is straight-line (haversine)**, not routed. For six shelters in one city that
  is honest; a routing API is not.
- **25 WCU will throttle a sustained burst.** The race harness reports throttles separately
  from lost races precisely so that result is never ambiguous.

## AI tools used

- **Claude (Anthropic), via Claude Code** — used throughout: drafting the design document,
  implementing the Lambdas and screens, and an end-to-end audit on 19 Dec that found and
  fixed a real concurrency defect (a multi-SKU bundle debited one SKU for the whole
  bundle's quantity, corrupting another bundle's allocation and making delivery
  impossible). AI-assisted commits are marked `Co-Authored-By` in the git history.
- **Google Stitch** — generated the first UI pass for the sign-in screen, which we then
  reviewed and changed; the review is written up in `docs/STITCH_NOTES.md`.

## Where to look in the code

```
amplify/functions/claim-bundle/transaction.ts   the transaction — this is the submission
amplify/functions/claim-bundle/core.ts          typed errors + ranked alternatives
amplify/functions/claim-bundle/idempotency.ts   the three-state gate
amplify/functions/amend-request/handler.ts      the second hard part
amplify/functions/start-run/handler.ts          CLAIMED -> IN_PROGRESS, the custody move
amplify/functions/split-bundle/transaction.ts   the split that moves no stock
apps/web/src/routes/volunteer/split-plan.ts     which part of a bundle to carve off
amplify/backend.ts                              single table, PROVISIONED 25/25
scripts/race.ts                                 the contention harness
scripts/golden-path.ts                          the end-to-end proof, incl. the invariant
```
