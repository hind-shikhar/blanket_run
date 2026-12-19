# Blanket Run

Winter relief logistics for Delhi NCR: collection points hold donated blankets and jackets,
shelters post what they need, volunteers drive between them.

Built for the AWS Winter Hack on **Amplify Gen 2 + Lambda + DynamoDB**, inside the
always-free tier. The full design is in [`MASTER_PLAN.md`](MASTER_PLAN.md).

**Live:** <https://main.d2c6lmokmarfkc.amplifyapp.com> — test accounts are listed in
[`SUBMISSION.md`](SUBMISSION.md#running-it); driving it by hand is
[`docs/RUNBOOK.md`](docs/RUNBOOK.md).

## The hard part

The problem statement's real requirement is not CRUD — it is **correctness under
contention**:

1. **Two volunteers claim the same bundle.** One atomic `TransactWriteItems` — bundle,
   request, one item per SKU, run, ledger — each with its own `ConditionExpression`.
   The index of the cancelled item is
   mapped to a typed error, so the loser is told *which* invariant failed, *who* won and
   *what to do instead* — never "something went wrong".
   → [`amplify/functions/claim-bundle/transaction.ts`](amplify/functions/claim-bundle/transaction.ts)

2. **The shelter's need changes mid-route.** Every request carries a monotonic `version`;
   amending it bumps the version, which makes any in-flight claim fail as `REQUEST_CHANGED`
   and surfaces an Amendment Card the volunteer must accept. Nothing reroutes a driver
   silently.

3. **A bundle holds more than one kind of thing.** The claim writes one
   conditional stock Update *per SKU*, so 20 blankets and 10 jackets move 20 and 10,
   not 30 off whichever line happened to be first. §5's invariant —
   `available + allocated + committed + Σdelivered == Σintake` — holds per SKU, and
   `scripts/golden-path.ts` asserts it against the real table rather than by eye.

```bash
npm install
npm run race     # 10 volunteers claim one bundle. Exactly one wins. No AWS needed.
npm test         # 73 tests: contention core, the split rules, amendment diff, seed data
npm run dev      # http://localhost:5173
```

`npm run race` runs against an in-memory store that evaluates the real condition
expressions, so it works with no AWS account. The three checks that need the deployed
backend are:

Each of them mutates the shared table, so **reseed between suites** — otherwise the next
one starts against a world the last one already spent, and fails with `INSUFFICIENT_STOCK`:

```bash
npm run reset && npm run seed    # fixtures, and forget every claim made against them
npm run golden                   # intake → bundle → request → claim → start → amend → deliver
npm run race -- --mode=lambda    # the same race through real DynamoDB isolation
npm run edge                     # 60 boundary conditions, each asserting a TYPED code
npm run live                     # both live subscriptions, in two real browsers
npm run e2e                      # both consoles in a real browser + a two-browser race
```

`npm run live` and `npm run e2e` drive a browser against `npm run dev`, so start that first.
`npm run golden` prints 49 assertions; `npm run edge` prints 60. Both are expected to be
green, and a single red line is a real failure, not noise.

`npm run edge` is the one that earns its keep: 39 boundary cases — a mistyped hub id, a
quantity the bundle does not hold, an amendment that would strip goods already in a van,
the same delivery confirmed twice — each asserting a *specific* one of the seven error
codes rather than merely "it failed", because every recovery screen keys off that code.
It runs in its own city partition, so it cannot appear on the demo board.

`npm run golden` is the one to run first: 26 assertions over the whole chain, including
the §5 invariant and both graded requirements. `npm run e2e` drives Chrome, screenshots
every screen at phone and desktop width, and races two signed-in volunteers for one
bundle — it reports console errors, horizontal overflow and a loser who was not told who
won. Create its Cognito identities once with `npm run e2e:users`.

## Shape

```
amplify/            backend — auth, the frozen schema, eight Lambdas, the single table (CDK)
packages/domain/    the hand-written contract: types, the 7 error codes, key builders
packages/fixtures/  state-complete seed data, one slice per owner
packages/ui/        design tokens and components, from the Stitch export
apps/web/           React + Vite: one entry screen, three role-routed consoles
scripts/            race.ts (contention harness), seed.ts, reset.ts
docs/               RUNBOOK.md (drive it by hand), DEMO_SCRIPT.md, STITCH_NOTES.md
```

Single DynamoDB table, **one** GSI, **PROVISIONED 25/25** — the free allowance exactly,
shared between the table (15/15) and the index (10/10). No VPC, no NAT gateway, no streams,
no SMS, no maps API. See §16.

## Deploying

One shared sandbox in `ap-south-1`, deployed by Shikhar only. Everyone else clones and uses
the `amplify_outputs.json` he commits — a second sandbox splits the capacity allowance.

The frontend is served from Amplify Hosting at <https://main.d2c6lmokmarfkc.amplifyapp.com>,
as a manually uploaded static bundle pointed at that same sandbox. It is a snapshot, not a
pipeline: there is no git connection, so a code change reaches it only after another
`npm run build` and upload.

```bash
nvm use 20            # Node 20 LTS. Amplify Gen 2 + CDK lag new Node majors.
npx ampx sandbox
```

Without it the app runs in **fixture mode** against `packages/fixtures`, which is how four
people build screens in parallel while the backend is down.

## Team

| | Owns every write to | Deliverables |
| --- | --- | --- |
| **Shikhar** | the table, `IDEM#` | platform, auth, the claim transaction |
| **Kinjal** | `HUB#`, `STOCK#`, `LEDGER#` | intake, stock board, bundles, activity feed |
| **Parth** | `SHELTER#`, `REQ#` | requests, amendments, delivery confirmation |
| **Aaryaa** | `VOL#`, `RUN#`, `packages/ui` | volunteer PWA, the interface system |

Exactly one function writes across prefixes — `claimBundle` — because that atomicity *is*
the answer to the hard part. See [`amplify/functions/claim-bundle/transaction.ts`](amplify/functions/claim-bundle/transaction.ts).
