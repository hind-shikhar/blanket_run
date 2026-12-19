# Stitch export — review and changes

**Source:** `stitch_blanket_run_relief_app.zip` → `code.html` + `images/`
**Covers:** one screen, *Sign In / Sign Up* — which is §9 item 4, Shikhar's auth / role entry screen.
**Ported to:** `apps/web/src/routes/auth/AuthScreen.tsx`, with tokens in `packages/ui`.

The palette, type scale, radii, spacing and motion tokens were lifted **verbatim** into
`packages/ui/src/tailwind-preset.js`. Stitch stays the design source of truth: change a
token there, then copy it into that file — never into a component.

Below is everything I changed, and everything I think still needs a decision.

---

## A. Changed in the port — and why

### 1. "Phone Number or Email" → "Email" ★ blocking
The field invited a phone number. §11 of the plan: *"No SMS/OTP flows. Cognito email
login."* A Cognito email user pool cannot authenticate a phone number, so every volunteer
who typed `+91 98765 43210` would have hit a login that could never succeed. Changed the
label, the placeholder (`you@example.org`), and `type="email"` + `autocomplete="email"`.

**Stitch needs the same edit** so the design and the build do not drift.

### 2. The role selector is a sign-up control, not a sign-in control ★ blocking
This is the most important one.

In the export, the three role cards sit above both tabs, and the CTA reads *"Continue as
Collection Center"*. On **sign up** that is right — the choice is written to the Cognito
`custom:role` attribute. On **sign in** it is a lie: the role already exists on the
account, and the router must send the user wherever that attribute says. If the picker were
honoured on sign-in, a volunteer could tap "Collection Center" and land in the hub console;
if it were ignored, the UI would be offering a choice it silently discards.

So: role cards render on **Sign Up** only. On Sign In the CTA is just *"Sign in"*, and
`App.tsx` routes by the attribute and guards each console route against it.

*(One exception, visible only to us: with no backend deployed the app runs in fixture mode,
where there is no Cognito attribute to read — so the picker stays, under a heading that
says so.)*

### 3. A verify-code step was missing entirely ★ blocking
Cognito emails a 6-digit code on sign-up. The export goes straight from **Continue** to the
app, so the flow as drawn cannot complete. Added a code-entry step with *Send a new code*
and *Back to sign in*.

**Stitch needs this screen.** It is a real state a real user sees. Two options:
- draw it (preferred — it is three elements), or
- have me add a pre-sign-up Lambda trigger that auto-confirms accounts, so the step
  disappears. That is a demo-only shortcut and I would rather not ship it.

### 4. "Forgot?" was a dead link (`href="#forgot"`)
Wired to the real Cognito reset flow, reusing the code-entry screen from (3). Needs its own
Stitch frame, or the link should be removed from the design.

### 5. The password rule is now stated before it is enforced
Cognito's default policy is 8+ characters with upper, lower and a number. The export shows
only `Enter your password`, so the rule is discovered by rejection. Added it as hint text
under the field on sign-up.

### 6. The location picker is hidden for Volunteer
The export shows **Location** for whichever role is selected, with four hard-coded Delhi NCR
hubs. A volunteer does not belong to a location — they drive between all of them. Shown for
Shelter and Collection Center only, and it now writes `custom:orgId`.

**Still open:** those four options are hard-coded in the design *and* in my port. They
should come from `listHubs` / `listShelters` once Kinjal's and Parth's seeds are real.
Right now the values match `packages/fixtures` (`H-DWARKA-12`, …).

### 7. Images: 4,251 KB → 48 KB ★ worth doing in Stitch too
| | before | after |
| --- | --- | --- |
| hero | 1,476 KB PNG @ 1376×768 | **44.2 KB** WebP @ 880×491 |
| Volunteer icon | 841 KB PNG @ 1024×1024 | **1.6 KB** WebP @ 128×128 |
| Shelter icon | ~1,100 KB **base64 inlined into the HTML** | **0.9 KB** WebP |
| Collection Center icon | 881 KB PNG @ 1024×1024 | **0.8 KB** WebP |

The hero renders at `h-36` (144 px) in a 390 px column; it was shipping a 1376 px PNG. The
role icons render at 40×40 and were shipping 1024×1024. And the Shelter icon is a base64
data URI *inside* `code.html`, which is why that file is 1.1 MB — it cannot be cached
separately and it blocks the first paint.

This matters more than it looks: §2.6 of the plan describes volunteers "on two bars of
signal in a basement". A 4 MB login screen is the first thing they would meet.
Files are in `apps/web/src/assets/`.

### 8. Markup hygiene
Dropped `data-stitch-vh`, `data-component-id`, `data-design-text-token`; converted the
vanilla-JS class-swapping to React state; replaced the Material Symbols webfont (a whole
font request for two glyphs — the eye and the pin) with a text `Show`/`Hide` toggle and no
pin. Kept every token class.

### 9. Accessibility
Kept your `role="tablist"` / `aria-selected` / `aria-pressed` — they were right. Added:
labels bound to inputs with `htmlFor`, `aria-invalid` + `aria-describedby` on errors,
`role="alert"` on the error banner, `aria-busy` on the submitting button, and
`alt=""` on the decorative role icons (the export left `alt` valueless, which is the same
intent but not valid HTML).

---

## B. Still needed from Stitch

Ranked by what blocks whom.

| # | Screen | Needed by | Why |
| --- | --- | --- | --- |
| 1 | **Lost-claim recovery** — "Claimed 3 s ago by Priya", with 3 ranked alternative bundles and a one-tap *claim the closest instead* | Aaryaa, 18 Dec | §2.7: *"Losing a race is a first-class UX state, not an error toast."* This is a graded requirement. The backend already returns the winner's name, the time and the ranked alternatives — nothing is drawn for it. **Most important missing screen.** |
| 2 | **Amendment Card** — `Shelter changed their ask: −15 blankets, +15 jackets` · `[Accept new plan] [Keep original] [Call shelter]` | Aaryaa + Parth, 19 Dec | The second graded requirement (§3.3.4, W8). Your `reroute-*` tokens look like they were made for exactly this and are currently unused. |
| 3 | **Volunteer board** — claimable bundle cards with hub, distance label, line items, status pill | Aaryaa, 18 Dec | W5. No map in v1 (§4) — a list with a distance label. |
| 4 | **Hub console** — intake keypad, stock bars with low/over-stock warnings, bundle builder, activity feed | Kinjal | W1, W2, §3.4 |
| 5 | **Shelter console** — request composer (priority + neededBy), open-needs list | Parth | W3 |
| 6 | **Verify-code** and **forgot-password** frames | — | See A3 and A4; I have built them, they are just undrawn. |
| 7 | **Error / empty / offline states** for each of the seven error codes in `packages/domain/errors.ts` | everyone | §13 item 2: a feature is not done until its failure path renders a *specific* recovery UI. |

### Two structural notes for whatever is drawn next

- **The export is phone-only** (`max-w-[390px]`). Right for the volunteer PWA; wrong for the
  hub and shelter consoles, which are used on a laptop at a desk with a stock table on
  screen. `AppShell` now takes `width="phone" | "console"` (390 px / 1024 px). The console
  frames need drawing at desktop width.
- **Status colours are implied but not assigned.** You have `sage` (green), `info` (blue),
  `reroute` (amber) and `error` (red). I bound them in `StatusPill` as
  AVAILABLE→sage, CLAIMED→info, DELIVERED→muted, CRITICAL→error, AMENDED→reroute.
  If you disagree, change `PILL_TONES` in `packages/ui/src/components/primitives.tsx` —
  one object, one place.

---

## C. One thing I would not change

The warmth. Orange-on-cream with the golden-hour photograph reads as *relief work*, not as
logistics software, and the 12/16/20 px radii and 120 ms state changes feel calm rather than
transactional. For an app whose hardest moment is telling a volunteer they lost a race,
that tone is doing real work. Keep it.
