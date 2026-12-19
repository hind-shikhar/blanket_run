# Runbook — run it yourself and check every screen

For anyone who wants to drive the app by hand rather than trust the scripts. Nothing here
needs knowledge of the codebase. Allow about 20 minutes for the full pass.

---

## 0. Before you start

You need **Node 20** (not 22, not 23 — see §12 of the plan) and, for the data steps, AWS
credentials for the account holding the sandbox.

```bash
node -v                 # must print v20.x
cd blanket_run
npm install
```

Check your credentials reach AWS:

```bash
aws sts get-caller-identity
```

If that errors, you can still run the app and the offline checks (§7); you just cannot
reseed the database.

**You do not need to deploy anything.** The backend is already live in `ap-south-1`, and
`amplify_outputs.json` is committed, so the app finds it automatically. Do **not** run
`ampx sandbox` — a second backend splits the free-tier allowance.

---

## 1. Put known data in the database

Every screen reads from one shared table. Start from a known world:

```bash
npm run reset           # deletes everything in the table
npm run seed            # writes the ~75 seed rows back
```

`reset` without `seed` leaves you with empty screens and nothing to click. Always run them
as a pair.

> **Remember this for later:** `npm run golden`, `npm run race`, `npm run edge` and the
> browser checks all *spend* this data — they claim bundles and deliver them. After any of
> them, run `npm run reset && npm run seed` again before testing by hand, or the board will
> look half-empty and claims will fail with `INSUFFICIENT_STOCK`. That is the data being
> used up, not a bug.

---

## 2. Start the app

```bash
npm run dev
```

Open **http://localhost:5173**. Leave this terminal running; use a second one for
everything else.

---

## 3. Sign in

Four test accounts already exist in Cognito, one per role. They were created with email
verification suppressed, so they just work — no inbox needed.

**Password for all four:** `E2e-Blanket!462245`

| Email | Role you land in | Acting as |
| --- | --- | --- |
| `e2e-hub@blanketrun.test` | Hub console | Dwarka Sector 12 hub |
| `e2e-shelter@blanketrun.test` | Shelter console | Nizamuddin Night Shelter |
| `e2e-volunteer@blanketrun.test` | Volunteer app | Volunteer one |
| `e2e-volunteer2@blanketrun.test` | Volunteer app | Volunteer two (for the race) |

These live in `e2e.local.json`, which is gitignored. If sign-in says the user does not
exist, recreate them with `npm run e2e:users`.

You can also **sign up** a fresh account from the entry screen, but Cognito will email a
confirmation code to whatever address you type, so use a real one or stick to the four above.

The role is stored on the account, so there is no role picker after sign-in — each account
lands directly in its own console. To switch roles, sign out and sign in as someone else, or
use a separate browser profile / incognito window to be two people at once.

---

## 4. Walk each console

### 4a. Hub console — `e2e-hub@blanketrun.test`

Four tabs. There is also a **hub picker** at the top: the account belongs to Dwarka, but you
can view any of the four hubs.

**Intake** — the donations desk.
- Pick a category and size, tap the number keypad, choose a condition, submit.
- ✅ The quantity should appear in **Stock** immediately.
- ✅ Choose condition **WORN** and submit: it is accepted, but it must **not** raise
  dispatchable stock — worn goods route to recycling. This is worth checking deliberately;
  it is the one intake rule that is easy to get wrong.

**Stock** — what this hub actually has.
- ✅ Bars per category, split into available / allocated / committed.
- ✅ Dwarka should show a warning naming what to ask donors for — it holds 310 adult
  blankets and 4 adult jackets, so the imbalance is the point.

**Bundles** — group stock into a pickup.
- Choose quantities and create a bundle; it gets a short code like `B-7K4`.
- ✅ Creating a bundle moves stock from **available** to **allocated** — the total must not
  change. Flip to Stock and confirm.

**Activity** — the ledger, newest first.
- ✅ Every action above should appear here: intake, recycling, bundle created, claims,
  departures, deliveries, variances. Nothing a hub does is invisible.

### 4b. Shelter console — `e2e-shelter@blanketrun.test`

One page: post a need, see what is on the way, amend a live request.

- **Post a need:** choose items, a priority (`CRITICAL` / `HIGH` / `NORMAL`) and a deadline.
  ✅ It appears in the list as `OPEN`.
- ✅ Each request shows requested / committed / delivered, so you can see what is promised
  versus what has arrived.
- **Change** on a live request opens the amendment editor — used in §6 below.

### 4c. Volunteer app — `e2e-volunteer@blanketrun.test`

Two tabs: **Board** and **My run**.

**Board**
- ✅ Available bundles, each with a distance label and the shelter it would serve.
- ✅ A green **● live** badge, meaning the subscription is connected.
- **No Claim buttons?** That is expected behaviour, not a break: a bundle is only claimable
  when some open shelter need matches its contents *and* still has room for the whole
  bundle. Reseed (§1) and they come back.

**A bundle too big for the shelter** — look for `B-6XJ` at Noida: 35 sleeping bags, while
the only open sleeping-bag need wants 20.
- ✅ Its button reads **Take 20**, not a greyed-out Claim, and the card explains that the
  other 15 stay at the hub.
- Tap it. ✅ You get a *new* bundle code on your run sheet carrying **20**, not 35 — the
  bundle was split, and the 15-unit remainder is back on the board for someone else.
- ✅ In the hub's **Activity** tab: a `BUNDLE_SPLIT` event. In **Stock**: nothing moved.
  A split redistributes goods between two bundles; it never crosses a counter.

**Claim** a bundle.
- ✅ A confirmation naming the bundle code, telling you to show it at the hub gate.
- ✅ The bundle disappears from the board.

**My run**
- ✅ The run sheet shows a real pickup address and a real drop address — not IDs.
- ✅ The pill reads **Claimed — not collected**, and the only action is
  **"I have collected it — start the run"**. There must be **no delivery form yet** — you
  cannot hand over goods still sitting at the hub.
- Tap it. ✅ The pill becomes **On the road** and the delivery form appears.
- **Confirm delivery:** quantities are pre-filled from the plan but editable. Deliver *less*
  than planned on purpose.
  - ✅ You are told the shortfall is recorded as a variance and returned to the hub.
  - ✅ In the hub's **Activity** tab: a `DELIVERED` event and a `VARIANCE` event.
  - ✅ In the hub's **Stock** tab: the undelivered remainder is back in available. It must
    never simply vanish.

---

## 5. Hard part one: two volunteers, one bundle

This is the core of the brief, and it needs two browsers at once.

1. `npm run reset && npm run seed`
2. Window **A**: normal window, sign in as `e2e-volunteer@blanketrun.test`
3. Window **B**: incognito window, sign in as `e2e-volunteer2@blanketrun.test`
4. Both on **Board**, both showing **● live**, both looking at the *same* bundle code.
5. Click **Claim** on that bundle in both windows as close together as you can manage.

Expected:

- ✅ Exactly **one** wins and gets the run.
- ✅ The other gets a recovery card, not an error toast: **"<name> claimed this first"**,
  with how long ago, *"Nothing was taken from you"*, and **three ranked alternative bundles**
  with distances, each claimable in one tap.
- ✅ Without touching window B, the claimed bundle **disappears from its board on its own**
  within a second or two. That is the live subscription; no refresh.

You do not have to be fast. Even seconds apart the loser gets the same card — the
difference is only the "claimed 3s ago" wording.

---

## 6. Hard part two: the need changes mid-route

1. Claim a bundle as a volunteer and **start the run** (§4c), so there are goods in transit.
2. Leave that window sitting on **My run**. Do not touch it.
3. In another window, as the shelter, press **Change** on that request and add some items.

Expected, in the volunteer's window, **with no reload and no interaction**:

- ✅ An **Amendment Card** appears within a second or two.
- ✅ It names *what* changed — e.g. `+10 blanket (child), newly asked for` — not merely
  "this request was updated".
- ✅ It offers **Accept the new list** and **Keep the original**. Declining is a real choice;
  nobody is silently rerouted while driving.

Then, still as the shelter, try to **cut** the request below what is already in the van:

- ✅ The edit is **refused**, and the message names the quantity already in transit. Goods on
  the road are a fact an edit may not pretend away.

---

## 7. The automated checks

These prove the same things, in bulk, with assertions instead of eyes. **Each one spends the
seed data, so reseed between them.**

No AWS account needed:

```bash
npm run race     # 10 volunteers claim one bundle. Exactly one wins.
npm test         # 73 unit tests
```

Against the live backend:

```bash
npm run reset && npm run seed
npm run golden                  # 49 assertions: intake → bundle → request → claim →
                                # start → amend → deliver, including the stock invariant

npm run reset && npm run seed
npm run race -- --mode=lambda   # the same race through real DynamoDB isolation

npm run reset && npm run seed
npm run edge                    # 60 boundary conditions, each asserting a typed error code
```

Driving a real Chrome (needs `npm run dev` running in another terminal):

```bash
npm run reset && npm run seed
npm run live                    # both live subscriptions, two real browsers

npm run reset && npm run seed
npm run e2e                     # every screen at phone + desktop width, then a real
                                # two-volunteer race. Screenshots land in .e2e-shots/
```

All of them print green `PASS` lines and a summary. A single red line is a real failure.

---

## 8. If something looks wrong

| What you see | Almost always |
| --- | --- |
| Empty boards, no bundles, no needs | The table was reset without seeding, or a check spent the data. `npm run reset && npm run seed`. |
| No **Claim** buttons on the board | No open need matches the remaining bundles. Reseed. |
| `INSUFFICIENT_STOCK` when claiming | Same cause: the goods were already claimed by an earlier run of a check. Reseed. |
| Badge not showing **● live** | The subscription did not connect. Reload the tab. |
| Sign-in says the user does not exist | The test identities were torn down. `npm run e2e:users`. |
| `npm run seed` fails with a credentials error | `aws sts get-caller-identity` first; the data steps need AWS, the app itself does not. |
| A wall of `LF will be replaced by CRLF` warnings | Cosmetic, Windows line endings. Harmless. |

To wipe the test accounts when you are finished: `npm run e2e:teardown`.
