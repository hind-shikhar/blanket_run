# Handoff — what landed, what is yours

Written by Shikhar on 18 Dec, **updated 19 Dec after the sandbox went up and the
remaining Lambdas were written**. Read §9 of `MASTER_PLAN.md` alongside this.

> **If you read one thing:** the 18 Dec version of this file said the sandbox was not
> deployed and that five Lambdas were stubs returning `NOT_IMPLEMENTED`. Both were true
> when it was written and neither is true now. Everything below reflects the repo as it
> actually stands.

## Done (Shikhar's six, §9)

| # | Deliverable | Where | State |
| --- | --- | --- | --- |
| 1 | Backend: Amplify Gen 2, Cognito email + `role`, schema, **PROVISIONED 25/25** | `amplify/` | **deployed** to `ap-south-1`, verified 15/15 + GSI1 10/10 |
| 2 | `claimBundle` — the 5-item transaction + cancellation→typed-error map | `amplify/functions/claim-bundle/` | done, 20 tests green, proven through real DynamoDB |
| 3 | Idempotency wrapper | `amplify/functions/claim-bundle/idempotency.ts` | done; replay returns the original result |
| 4 | Auth / role entry screen | `apps/web/src/routes/auth/AuthScreen.tsx` | done, from the Stitch export |
| 5 | `scripts/race.ts` — 10-way contention harness | `scripts/race.ts` | done, green in **both** modes |
| 6 | Fixture slice: bundles AVAILABLE/CLAIMED + `IDEM#` rows | `packages/fixtures/src/contention.ts` | done |

No AWS account needed for the first two:

```bash
npm install
npm run race          # 10 concurrent claims -> exactly one winner
npm test              # 44 tests over the contention core, the diff, and the seed data
npm run dev           # the app at http://localhost:5173
```

## The sandbox is up

One shared sandbox in `ap-south-1`, as §14 requires. `amplify_outputs.json` is committed —
clone, `npm install`, and you are pointed at it. **Do not run `ampx sandbox` yourself**: a
second one splits the 25/25 allowance and takes us off the free tier (§16 rule 3).

```bash
export AWS_REGION=ap-south-1
npx ampx sandbox --once          # Shikhar only, after a backend change
```

Three things did need a nudge on the way up, in case they bite again:

1. **Both subscriptions were silently dead** while the badge said they were live. A custom
   subscription publishes only for a mutation that goes *through AppSync* — a direct
   `InvokeCommand` tests a path no user takes. `npm run live` now drives both in real
   browsers so this cannot regress quietly.
2. **`AWSJSON` was double-encoded.** The Lambdas stringified fields AppSync encodes for
   them, so `alternatives.map` was not a function and the lost-claim card crashed. Return
   plain values from a Lambda; let AppSync serialise.
3. **Seeding restored only half a world**, and failed reads fell back to fixtures silently,
   so a browser showed a full board while every read was failing. Read failures are loud now.

After any backend change, re-check that the table still says **Provisioned 15/15 +
GSI1 10/10**, not On-demand. That check is §16 rule 1, and Amplify's default is the wrong one.

## Yours

The ownership table stands — it is about **who may write which key prefix** (§9), not who
typed the first draft. The bodies are written; change them freely.

| Owner | Files |
| --- | --- |
| **Kinjal** | `amplify/functions/donation-intake/handler.ts`, `create-bundle/handler.ts`, `packages/fixtures/src/{hubs,ledger}.ts`, `scripts/{seed,reset}.ts`, `amplify/data/resolvers/list{Hubs,HubStock,Bundles,Ledger}.js` |
| **Parth** | `amplify/functions/{create-request,amend-request,confirm-delivery}/handler.ts`, `packages/fixtures/src/shelters.ts`, `resolvers/list{Requests,OpenNeeds}.js`, `resolvers/onRequestAmended.js` — **and `packages/domain/types.ts` + `errors.ts`, which are yours** |
| **Aaryaa** | `packages/ui/`, `apps/web/src/routes/volunteer/`, `amplify/functions/start-run/`, `packages/fixtures/src/volunteers.ts`, `resolvers/list{BoardBundles,Runs}.js`, `resolvers/onBundleChanged.js` |

### I wrote things that belong to other people

The repo was empty but for `MASTER_PLAN.md`, and §8's two decouplers have to exist before
anyone can compile — so the v0 scaffolding, and then the handler bodies, are **not a claim
on ownership**:

- `packages/domain/types.ts` + `errors.ts` — **Parth's** (§15 commit 1). The schema conforms
  to these, so they had to exist before `amplify/data/resource.ts` could.
- `packages/ui/` tokens + five components — **Aaryaa's** (§15 commit 2). Lifted from the
  Stitch export; my auth screen could not be built without them.
- `packages/fixtures/index.ts` loader with `--only=` + `scripts/{seed,reset}.ts` —
  **Kinjal's** (§15 commit 3).
- Every handler body, every screen, and `start-run/`. Written so the chain could be proven
  end to end before the freeze. The §9 owner of each still owns it.

`packages/domain/keys.ts` is mine and should stay mine: it is the single-table key builder,
and three people writing key strings by hand is how orphan rows happen. **Never hand-write
a key string.** Use `key.*` and `gsi1.*`.

## The schema is frozen

`amplify/data/resource.ts` holds every operation, every argument and the
`{ ok, data, error }` envelope. Per §12: a schema change is announced in the group and
paired with a `types.ts` change **first**, so a break surfaces as a compile error rather
than a runtime mystery.

Two things I had to decide to make it deployable:

- **No `a.model()`.** `a.model()` creates one DynamoDB table *per model*; §5 is one table
  with one GSI, and the 25 WCU allowance is shared across the table and its index. The table
  is CDK in `backend.ts`; reads are AppSync JS resolvers against it; mutations are Lambdas.
- **`claimBundle` takes an extra `volunteerName`.** Without it a loser is told
  *"claimed by V-RACER-01"*. §2.7 wants *"claimed by Priya"*.

### One schema change since the freeze: `startRun`

Announced here because §12 says it must be. A run is now born **`CLAIMED`** and `startRun`
moves it to `IN_PROGRESS`:

```
claimBundle      -> RUN#CLAIMED#<runId>       "this bundle is mine"
startRun         -> RUN#IN_PROGRESS#<runId>   "I have it, I am on the road"
confirmDelivery  -> RUN#DELIVERED#<runId>     "this is what I handed over"
```

Paired with `types.ts` first, as the rule requires: `RUN_STATUSES` gained `CLAIMED`,
`Run.startedAt` became optional, and `Run.claimedAt` was added. Why it matters: §5 access
pattern 7 reads an active run as `SK begins_with RUN#IN_PROGRESS`. While a claim wrote that
status directly, the partition meant "someone tapped Claim", which is not the same as a van
being out — and the hub, looking at its own floor, needs to tell a bundle that is spoken for
from one that has actually gone.

**Consequence for anyone calling `confirmDelivery`:** a run that is still `CLAIMED` cannot be
delivered. It returns `VALIDATION` with `status: 'CLAIMED'` and a message telling the
volunteer to confirm collection first.

## One place the plan is wrong, and what I did about it

§3.1 writes transaction item (b) as:

```
Condition: version = :expectedRequestVersion
           AND committedQty + :qty <= requestedQty      ← not valid DynamoDB
           AND #status = 'OPEN'
```

**DynamoDB `ConditionExpression` has no arithmetic.** Both sides of a comparison must be an
attribute path or a value; `committedQty + :qty` will not parse.

The fix, in `transaction.ts`: the Lambda reads the request first and passes
`maxCommittedQty = requestedQty - qty`, and the condition becomes
`committedQty <= :maxCommitted`. It is exactly as safe, because `requestedQty` can only
change through `amendRequest`, which bumps `version` — and item (b) still conditions on
`version`. A changed ask fails as `REQUEST_CHANGED` before the headroom bound can go stale.

**Parth:** this is why `amendRequest` must bump `version` on every edit, including one that
only lowers a quantity. If it ever edits `requestedQty` without a version bump, the claim
transaction's headroom check silently reads a stale bound.

## Known gaps

The honest list for a reviewer is in `SUBMISSION.md`. What matters to *us*, working on it:

- **Authorization is by role attribute, routed client-side.** Any authenticated user can
  call any mutation. Cognito groups with per-operation rules are designed, not built.
- `race.ts --mode=lambda` invokes the Lambda directly rather than going through AppSync, so
  it proves the transaction, not the GraphQL authorization path. `npm run e2e` covers that
  path instead: two signed-in volunteers race through the real UI.
- **The verification scripts share one table.** `golden`, `race` and `edge` all mutate the
  seeded fixtures, so run `npm run reset && npm run seed` between them. Running them back to
  back without reseeding fails with `INSUFFICIENT_STOCK`, which looks like a bug and is not.
- No `prod` branch and no deploy from one yet (§0's 15:00 freeze step). Hosting is
  deliberately not deployed at all (§16): its free tier is the 12-month one, not
  always-free, and nothing in the rules requires a live URL.
- The polling fallback for subscriptions (§12) was never needed, so it was never built. If
  sockets misbehave on the day, that is the lever, and it does not exist.
