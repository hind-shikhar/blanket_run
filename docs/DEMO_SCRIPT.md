# Demo video — shot list and script

**Hard limits from the rules:** 3 minutes maximum · uploaded to YouTube · public or
unlisted · **open it in a signed-out browser and confirm it plays before submitting.**

Two rules shape every choice below:

> "Your project has to use AWS, and your demo video has to show it. Naming AWS in the
> writeup alone is not enough."

> "Judges score only what is submitted. There is no live demo and no call. A feature
> shown only in the writeup does not count."

So: **AWS must be visibly on screen**, and **anything you want credit for must happen in
these three minutes**. The two hard parts get 85 seconds of the budget between them.

---

## Before you hit record

```bash
npm run reset && npm run seed    # clean, known state — do NOT skip
npm run dev                      # leave running
```

Open and arrange in advance, so no tab is hunted for on camera:

1. Chrome window **A** — volunteer, signed in, on the Board. Phone-width (DevTools device toolbar, 390px).
2. Chrome window **B** — a *second* volunteer, signed in, same board. Phone-width, side by side with A.
3. Chrome tab — shelter console, signed in.
4. Chrome tab — hub console, signed in, Activity tab.
5. Chrome tab — **AWS console → DynamoDB → Tables → BlanketRun → the "Additional settings" view showing Provisioned 15/15 and GSI1 10/10.**
6. Chrome tab — **AWS console → Lambda → the six `blanketrun` functions in one list.**
7. A terminal, large font, cleared.

Mute notifications. Record at 1080p. Record the two phone windows side by side for the
race — a split screen is what makes "exactly one wins" undeniable.

---

## 0:00 – 0:20 · The problem, over the real board

> "A volunteer group has donated blankets sitting across several collection points.
> Shelters need specific things. Volunteers drive between them. Today that runs on a
> WhatsApp group and a spreadsheet — so two volunteers drive to the same hub for the same
> bundle, and nobody knows what stock is actually there."

**On screen:** the volunteer board, scrolling slowly. Real bundles, hub names, distances.

---

## 0:20 – 0:55 · Hard part one: two volunteers, one bundle ★

**On screen:** the two phone windows, side by side, same bundle visible in both.

> "Both of these volunteers are looking at bundle B-ALT-1. Watch."

Click **Claim** in A, then immediately in B.

> "One wins."

**A:** `Claimed — it is yours.`

> "The other does not get an error toast. They are told who beat them, when, that nothing
> was taken from them — and they are offered the three nearest alternative bundles, each
> claimable in one tap."

**B:** zoom into the recovery card. Let the judge read `claimed this first`, the
`3 nearby alternatives`, the `Take this` buttons.

> "And the bundle has already left both boards. That is a GraphQL subscription, not a
> refresh."

---

## 0:55 – 1:25 · Hard part two: the need changes mid-route ★

**On screen:** the winning volunteer's **My run** tab, then the shelter tab.

First, put the volunteer on the road. The run opens as *claimed, not collected* — tap
**I have collected it — start the run**.

> "A claim makes the bundle yours. It does not put a van on the road — so the hub can
> still see this bundle sitting on its floor until the volunteer says they have it."

> "Now the volunteer is driving. The shelter's need changes."

In the shelter console: **Change** on the live request → add 10 child blankets → save.

> "Every request carries a version. Amending it bumps that version, which makes any
> in-flight claim fail — and the volunteer who is already driving gets this."

Switch to the volunteer's **My run** tab. Show the **Amendment Card**.

> "Not 'this request was updated'. The actual diff: plus ten child blankets, newly asked
> for. They accept or decline. Nobody gets silently rerouted while they are driving."

Then, briefly, back in the shelter console, try to cut the request below what is in the van:

> "And an edit that would strip goods already on the road is refused, with the number
> that is already in transit."

---

## 1:25 – 1:50 · It is provably correct, not just working

**On screen:** the terminal.

```bash
npm run golden
```

Let the 35 green PASS lines scroll. Hold on the last two:

> "Thirty-five assertions, against the real table — including the invariant that matters:
> available plus allocated plus committed plus delivered always equals everything that
> ever came in. Per SKU. If that ever drifts, the stock numbers are lying, and this is
> what stops it."

Then:

```bash
npm run race -- --mode=lambda
```

> "Ten volunteers, one bundle, straight at the deployed Lambda. One winner. Nine losers,
> every one with a typed error — never a generic failure."

---

## 1:50 – 2:35 · Built on AWS ★

**On screen:** the AWS console tabs. This section exists because the rules require the
video to show AWS. Do not rush it.

**Lambda tab:**

> "Six Lambdas. Every mutation that moves stock is one, because the invariant has to be
> enforced server-side."

**DynamoDB tab — the table, then Indexes:**

> "One DynamoDB table, one index. The claim is a single TransactWriteItems across the
> bundle, the shelter's request, one stock item per SKU, the run and a ledger event — each
> with its own condition expression. DynamoDB cancels the whole thing and tells us *which*
> item failed, and the index of that item is the error code the volunteer sees. No lock
> table, nothing to get stuck when a phone dies in a tunnel."

**Point at the capacity numbers:**

> "Provisioned fifteen and ten — exactly the twenty-five unit always-free allowance,
> shared between the table and the index. This whole thing costs zero dollars."

Briefly show the editor on `amplify/functions/claim-bundle/transaction.ts`, scrolled to
the condition expressions.

> "Amplify Gen 2 defines all of it — Cognito, AppSync, the Lambdas — and CDK builds the
> table, because `a.model()` would have given us one table per model and this transaction
> has to cross five of them."

---

## 2:35 – 3:00 · Close

**On screen:** the hub console, Activity tab.

> "Every movement writes a ledger event, in the same transaction that moved the stock. The
> counters are a cache; this is the record."

Scroll the feed once — INTAKE, BUNDLE CREATED, BUNDLE CLAIMED, DELIVERED, VARIANCE.

> "Blanket Run. The hard part of this brief is not the screens — it is staying correct when
> two people act at once and the plan changes underneath them. That is the part we built
> first, and it is the part we can prove."

---

## Checklist before you upload

- [ ] Under 3:00. If over, cut from §1:25–1:50, not from the two ★ sections.
- [ ] AWS console is clearly visible and legible at 1080p.
- [ ] Both hard parts are *demonstrated*, not described.
- [ ] No AWS account number, access key or personal email readable on screen —
      pause and blur if the console shows the account id in the top-right.
- [ ] Uploaded to YouTube, set public or unlisted.
- [ ] **Opened in a signed-out / incognito browser and confirmed to play.**
- [ ] Link pasted into `SUBMISSION.md` and into the submission form.
