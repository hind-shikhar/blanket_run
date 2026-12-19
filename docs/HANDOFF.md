# Handoff — what landed, what is yours

Written by Shikhar, 18 Dec. Read §9 of `MASTER_PLAN.md` alongside this.

## Done (Shikhar's six, §9)

| # | Deliverable | Where | State |
| --- | --- | --- | --- |
| 1 | Backend: Amplify Gen 2, Cognito email + `role`, schema, **PROVISIONED 25/25** | `amplify/` | written, **not yet deployed** — see below |
| 2 | `claimBundle` — the 5-item transaction + cancellation→typed-error map | `amplify/functions/claim-bundle/` | done, 13 tests green |
| 3 | Idempotency wrapper | `amplify/functions/claim-bundle/idempotency.ts` | done |
| 4 | Auth / role entry screen | `apps/web/src/routes/auth/AuthScreen.tsx` | done, from the Stitch export |
| 5 | `scripts/race.ts` — 10-way contention harness | `scripts/race.ts` | done, passes locally |
| 6 | Fixture slice: bundles AVAILABLE/CLAIMED + `IDEM#` rows | `packages/fixtures/src/contention.ts` | done |

```
npm install
npm run race          # 10 concurrent claims -> exactly one winner
npm test              # 13 tests over the contention core
npm run dev           # the auth screen at http://localhost:5173
```

## ⚠ The one thing I could not do

**The sandbox is not deployed.** This machine has no AWS CLI, no credentials and no
`~/.aws`, and Node is **v23.3.0** — the exact version §12 flags as high-risk for Amplify
Gen 2. Nothing in `amplify/` has been run against AWS, so treat it as *written and
typechecked, not proven*.

Shikhar, from the repo root, with credentials present:

```bash
nvm install 20 && nvm use 20     # MUST be 20.x — §12. nvm is not installed here either.
node -v                          # v20.x, not v23
export AWS_REGION=ap-south-1
npx ampx sandbox                 # keep it running; this is the team's only backend
```

Then, in a second terminal:

```bash
npm run seed -- --only=contention
npm run race -- --mode=lambda    # ★ the real proof. Local mode does not replace this.
```

Expect to fix things on the first deploy. The parts most likely to need a nudge, in order:
1. the two subscription resolvers (`amplify/data/resolvers/on*.js`) — custom subscriptions
   are the fiddliest part of the schema, and the §12 fallback is 3 s polling behind a flag;
2. the `BlanketRunTableDataSource` name must match between `backend.ts` and `data/resource.ts`;
3. `logging: { retention: '1 day' }` needs a recent `@aws-amplify/backend`.

After the first deploy, run the §14 log-retention loop and confirm in the console that the
table says **Provisioned 15/15 + GSI1 10/10**, not On-demand. That check is §16 rule 1.

## Yours

Each of you has a **stub with your name on it** and the contract already frozen around it.
You write the body; nothing else moves.

| Owner | Files |
| --- | --- |
| **Kinjal** | `amplify/functions/donation-intake/handler.ts`, `create-bundle/handler.ts`, `packages/fixtures/src/{hubs,ledger}.ts`, `scripts/{seed,reset}.ts`, `amplify/data/resolvers/list{Hubs,HubStock,Bundles,Ledger}.js` |
| **Parth** | `amplify/functions/{create-request,amend-request,confirm-delivery}/handler.ts`, `packages/fixtures/src/shelters.ts`, `resolvers/list{Requests,OpenNeeds}.js`, `resolvers/onRequestAmended.js` — **and `packages/domain/types.ts` + `errors.ts`, which are yours** |
| **Aaryaa** | `packages/ui/`, `apps/web/src/routes/volunteer/`, `packages/fixtures/src/volunteers.ts`, `resolvers/list{BoardBundles,Runs}.js`, `resolvers/onBundleChanged.js` |

### I wrote three things that belong to other people

The repo was empty but for `MASTER_PLAN.md`, and §8's two decouplers have to exist before
anyone can compile. So these are **v0 scaffolding, not a claim on ownership** — change them
freely, they are yours:

- `packages/domain/types.ts` + `errors.ts` — **Parth's** (§15 commit 1). The schema conforms
  to these, so they had to exist before `amplify/data/resource.ts` could.
- `packages/ui/` tokens + five components — **Aaryaa's** (§15 commit 2). Lifted from the
  Stitch export; my auth screen could not be built without them.
- `packages/fixtures/index.ts` loader with `--only=` + `scripts/{seed,reset}.ts` —
  **Kinjal's** (§15 commit 3).

`packages/domain/keys.ts` is mine and should stay mine: it is the single-table key builder,
and three people writing key strings by hand is how orphan rows happen. **Never hand-write
a key string.** Use `key.*` and `gsi1.*`.

## The schema is frozen

`amplify/data/resource.ts` holds all 14 operations, every argument and the
`{ ok, data, error }` envelope. Per §12: after tonight, a schema change is announced in the
group and paired with a `types.ts` change **first**, so a break surfaces as a compile error
rather than a runtime mystery.

Two things I had to decide to make it deployable:

- **No `a.model()`.** `a.model()` creates one DynamoDB table *per model*; §5 is one table
  with one GSI, and the 25 WCU allowance is shared across the table and its index. The table
  is CDK in `backend.ts`; reads are AppSync JS resolvers against it; mutations are Lambdas.
- **`claimBundle` takes an extra `volunteerName`.** Without it a loser is told
  *"claimed by V-RACER-01"*. §2.7 wants *"claimed by Priya"*.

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

- Not deployed; nothing has touched real DynamoDB. See above.
- Subscriptions are declared but unexercised; the polling fallback (§12) is not built.
- The five stub Lambdas return `NOT_IMPLEMENTED`, which is deliberately **not** one of the
  seven codes in `errors.ts` — it is meant to look wrong until it is replaced.
- `race.ts --mode=lambda` invokes the Lambda directly rather than going through AppSync, so
  it proves the transaction, not the GraphQL authorization path. Worth one manual two-browser
  test at the 18 Dec golden-path checkpoint.
- The §5 invariant is asserted in `race.ts` for the contention slice only. Check it by eye
  across the whole chain after the golden path, as §5 says.
