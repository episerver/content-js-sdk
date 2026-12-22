# PRD Summary: Agentic Experimentation in CMS (CMS SaaS + Feature Experimentation)

Source: [PRD: Agentic Experimentation in CMS](https://optimizely-ext.atlassian.net/wiki/spaces/WEX/pages/1771143263/PRD+Agentic+Experimentation+in+CMS+CMS+SaaS+Feature+Experimentation)
(Confluence, status: **Draft**, author Dejan Dragusin). Target: V1 Beta end of February
2027, GA by March 31, 2027.

## The problem

CMS SaaS customers can't test the content they manage, where they manage it:

- **Web Experimentation** runs as a client-side layer bolted onto the rendered site — it
  doesn't know which fields CMS controls, breaks when editors update a page, and winners
  must be rebuilt by hand.
- **Feature Experimentation (FX)** is the right technical fit for a headless CMS, but
  nothing connects the two today. Every site hand-builds its own bridge: a developer wires
  the FX SDK, invents a flag-to-CMS-variation mapping, fetches the right variation from
  Graph, sets up every flag manually in FX, and adds a custom event per metric.
- The CMS team's own follow-up to run experiments from the CMS UI
  ([CMS-41601](https://optimizely-ext.atlassian.net/browse/CMS-41601)) is stuck in backlog,
  blocked on FX API authentication.

**Impact:** content teams rarely test; joint CMS+Experimentation customers discover two
unconnected tools; competitors that bundle CMS with testing (Webflow, Contentful+Ninetailed)
win consolidation deals — Optimizely went from 6 wins/3 losses to 0 wins/6 losses in
CMS-led deals against Adobe AEM+Target in 2026.

## The fix: Mark as the bridge

Instead of integrating CMS and FX directly, Optimizely's AI agent **Mark** sits between
them: it drafts variations in CMS, configures the experiment in FX, monitors it, and
promotes the winner back into CMS content. A person approves every launch, stop, and
publish in V1.

## Terminology

Terms used throughout the PRD and the diagrams above, explained in the context of this
feature (a CMS editor running an A/B test through Mark and FX).

### Ranked ideas

The list of test ideas Mark proposes for a page, ordered by expected impact (not just
listed randomly). Each idea is a candidate change to test, not a guarantee it will win.

> Example: for a product page, Mark might rank ideas as (1) move the "Add to cart" button
> above the fold, (2) add a trust badge near the price, (3) shorten the product
> description — ranked because pages with a similar layout saw the biggest lift from
> button placement in past tests.

Each idea in the PRD comes with its own **hypothesis**, **evidence**, primary **metric**,
and expected **runtime**, so an editor can judge it without reading raw data first.

### Evidence

The data Mark cites to justify why an idea is worth testing, so the recommendation isn't a
guess. The PRD names three sources:

- **Traffic and conversion data** — from web activity tracking and Optimizely Analytics
  (how many visitors reach the page, where they drop off).
- **The page's own content and structure** — read from CMS (what's already on the page,
  what's missing compared to similar pages).
- **Past learnings** — from Mark IQ, i.e. what won or lost in previous, similar tests
  elsewhere in the account or product.

> Example: "68% of mobile visitors scroll past the hero without clicking, and a similar
> hero redesign on your /pricing page lifted clicks 12% last quarter" is evidence behind
> an idea to redesign this page's hero.

### Traffic

The visitors arriving at the page being tested, and how they're split between the test's
**arms** (the original and each variation). In a 50/50 A/B test, half of traffic sees the
original, half sees the variation. "Traffic split" in the flow diagram is the percentage
allocation an editor can adjust (e.g. 90% original / 10% variation, to limit exposure
early on) before the test starts.

### Impression

In plain words: an impression is Optimizely's way of saying **"this specific visitor
really did see this specific variation — count it."** Nothing about a visitor's result
counts toward the test (not in the sample size, not in the final percentages) until an
impression has been recorded for them.

**Simple analogy — handing out flyers.** Say you have two versions of a flyer, A and B.
You print 100 of each and ask a helper to hand them out on the street, alternating A, B,
A, B. Printing and handing out the flyers is like "deciding" — you've picked who gets
which version. But if someone takes a flyer and drops it straight in the trash without
looking, that doesn't help you learn anything. Only when someone actually **reads** the
flyer does it count toward your test. That moment of reading it is the **impression**.

**A second analogy — a TV commercial.** A TV channel schedules ad A to play at 8:00 PM and
ad B to play at 8:05 PM. The scheduling is "deciding" — it's already fixed which ad airs
when. But if nobody has the TV on at 8:00 PM, ad A technically played, yet zero people saw
it — zero impressions. Only the viewers who actually have the TV on, tuned to that
channel, at that exact moment, generate an impression. A test that only counted "ad was
scheduled" instead of "ad was actually watched" would wildly overcount how many people it
really reached.

**Grounded in this project's own code**, [`fx.ts`](src/lib/fx.ts):

```ts
const decision = user.decide(ruleset); // line 77
```

Here, this single line does *two* things at once, automatically:

1. **Picks** a variation for this visitor (e.g. `"k_drama"`, `"action"`, or `"sports"`),
   based on their cookie ID and the traffic split configured in FX.
2. **Fires the impression** — the Optimizely SDK sends an event to FX right then, saying
   "visitor X was just shown variation Y," which is what makes that visitor count in your
   FX results dashboard.

Because this sample renders the page fresh on every request (no caching of the rendered
HTML), step 1 and step 2 can safely happen together, in the same `decide()` call, with no
extra work needed — what you see in `fx.ts` is the simplest possible case.

**Why bigger sites can't always do that in one step.** If a site *caches* the rendered
page (so it doesn't rebuild the HTML on every single visit — see the
[end-to-end flow diagram](#end-to-end-flow-v1) above, step "Fetch page"), then "deciding"
which variation to serve might happen once, when the page is first built and stored, not
on every real visit afterward. If the SDK fired the impression at that moment, it would
only count *one* visitor, even though hundreds of different visitors go on to actually see
that same cached page from the stored copy. To fix that, those sites call `decide()` a
*second* time, in the visitor's browser, at the exact moment the page is displayed, purely
to re-fire the impression correctly for that one real visitor — this time with the
decision-making part turned off, since it was already decided when the page was built.

> Real-world numbers: say variation B is shown to 1,000 different visitors from one cached
> copy of the page. If the impression only fired once (when the cache was built), FX would
> report "1 visitor saw variation B" — making the test's results meaningless. Firing the
> impression again in each visitor's own browser is what makes FX correctly report "1,000
> visitors saw variation B."

### Metrics

What the experiment measures to decide if a variation is better than the original. The
PRD distinguishes:

- **Primary metric** — the main success measure the test is judged on (e.g. "form
  submissions" or "add-to-cart clicks").
- **Secondary metrics** — other measures tracked alongside, for context (e.g. "time on
  page").
- **Guardrail metrics** — measures that must *not* get worse, even if the primary metric
  improves (e.g. bounce rate, page load time); a guardrail regression can trigger an alert
  or (in V2) an automatic pause.

V1's "metrics without code" design point means Mark picks from events the site already
sends via Optimizely Tag Manager (page views, clicks, form submits) instead of requiring a
developer to instrument a new custom event for every test.

### Audience

The subset of visitors eligible to be included in the test at all, defined by conditions
such as device type, geography, logged-in status, or a referral source. Visitors outside
the audience never get bucketed into the test — they just see the default page.

> Example: an audience of "mobile visitors in the US, not logged in" means a desktop
> visitor, or a visitor from the UK, is excluded from the test entirely and always sees
> the original page.

An experiment can run with no audience restriction (everyone is eligible); a
personalization, by contrast, *requires* at least one audience per rule, since its whole
purpose is to show different content to different groups.

### Hypothesis

A one- or two-sentence, falsifiable statement of what the team believes the change will
do, and why — written in a standard "if we do X, then Y will happen, because Z" shape.

> Example: "If we move the trust badge next to the price (X), conversion rate will
> increase (Y), because visitors currently hesitate at the price step due to perceived
> risk (Z)."

Mark generates the hypothesis with each ranked idea, and it's the first thing shown in the
one-summary review before an editor approves a launch.

### Runtime

How long the test needs to run before it has collected enough data to trust the result.
The PRD ties this to a **sample size estimate** — Mark calculates runtime from expected
traffic volume, the number of variations, and the minimum detectable effect, then shows it
as part of the review summary (e.g. "expected runtime: ~3 weeks").

Runtime is an estimate, not a hard deadline: Mark re-checks progress and may report the
test needs longer if traffic is lower than expected, or flag it as ready sooner if a
strong effect is detected early (though declaring a winner still requires statistical
significance, not just elapsed time).

### Sample size / significant result

**Sample size** is the number of visitors (per arm) the test needs to see before a result
can be trusted — too few visitors and a measured difference could just be random noise.
Mark estimates this up front from the baseline conversion rate and the smallest effect
worth detecting.

A **significant result** (statistical significance) means the observed difference between
a variation and the original is unlikely to be due to chance alone, at a given confidence
threshold (commonly 95%). The PRD is explicit that Mark **"declares a winner only on a
statistically significant result"** — reaching the planned runtime or sample size doesn't
by itself mean a variation wins; it can also conclude as "inconclusive," in which case the
original page stays and the learning is saved for the next idea.

> Example: variation B shows a 4% higher conversion rate than the original after 2 weeks,
> but with only 200 visitors per arm the difference isn't statistically significant yet —
> Mark keeps the test running rather than declaring B the winner.

### CRO

**Conversion Rate Optimization** — the overall discipline of improving the percentage of
visitors who complete a desired action (buy, sign up, submit a form), typically through
structured experimentation like A/B testing. It's referenced in the PRD via the **"CRO
Manager VT V2"** (a separate Virtual Teammate build that already creates CMS content
variations and FX flags) and the shared "CMS bridge" that both the CRO Manager and this
PRD's Mark flow reuse, so the two efforts don't duplicate the same plumbing.

## End-to-end flow (V1)

```mermaid
flowchart TD
    A["Editor opens a page in CMS SaaS"] --> B["Asks Mark: chat, or\n'Suggest ideas' / 'Create an experiment'"]
    B --> C{"Has FX already?"}
    C -->|No| C1["Mark provisions FX project\n+ one-time front-end setup\n(verified on preview)"]
    C -->|Yes| D
    C1 --> D["Mark proposes ranked ideas\n+ evidence (traffic, CMS content, past learnings)"]
    D --> E["Mark drafts variations as\nCMS content variations"]
    E --> F["Editor reviews/edits variations\nin normal CMS editor"]
    F --> G["Mark builds FX flag + A/B rule:\nmetrics, audience, traffic split — OFF"]
    G --> H["Editor reviews ONE summary\n(hypothesis, variations, metrics, runtime)"]
    H --> I{"Editor approves\nwhen it starts"}
    I -->|"now / later / scheduled /\nwith page publish"| J["Test goes live;\nCMS marks content 'under test'"]
    J --> K["Mark monitors health + results daily\n(SRM, zero traffic, guardrail breaks)"]
    K --> L{"Reached sample size /\nsignificant result?"}
    L -->|No, keep running| K
    L -->|Yes| M["Mark explains outcome\nin plain language"]
    M --> N{"Editor approves\npromotion"}
    N -->|Approve| O["Winner becomes page's default\ncontent via normal CMS publish;\nflag retired"]
    N -->|Reject / inconclusive| P["Original page stays;\nlearning saved for next idea"]
```

A parallel entry point, **"Let's start personalizing,"** hands the same page context to
the **Personalization Strategist VT** instead of running an A/B test — same CMS↔FX bridge,
different downstream agent.

## Why now

- Mark already acts across CMS and FX via the Personalization Strategist and CRO Manager
  VT V2 builds, which sidesteps the FX API auth blocker that stalled CMS-41601.
- Field demand is explicit (Product Council request: *"I have a variation in SaaS CMS →
  Opal, set up an A/B test or personalization campaign for me"*).
- 2027 EO strategy names "Lead with the platform: EO in every CMS account" as a top-five
  choice.

## Business case

| Metric | EO alone | EO + CMS | EO + Mark + CMS |
|---|---|---|---|
| EO $ renewal (Q1–Q3 2026) | 68.6% | 88.3% | **95.5%** |

- 1,448 CMS accounts ($103M ARR) currently have zero Experimentation.
- Mark deals attached to EO+CMS win 55% of the time vs. 26% for EO without CMS.
- Contributes to the OKR of ≥50% of experiments being Mark-assisted (33.5% today).

## Phased roadmap

Three phases, each building on the last: V1 keeps a person approving every step, V2 earns
autonomy opt-in per site, V3 runs the full loop autonomously within customer-set policies.

### V1 — Approval at every step

```mermaid
flowchart TD
    v1a["FX provisioning +\none-time site setup"]
    v1b["Ideas → draft variations →\nFX setup → review → approve"]
    v1c["Monitoring + plain-language\nresults, content-under-test locks"]
    v1d["Promote winner to CMS\non approval"]
    v1a --> v1b --> v1c --> v1d
```

### V2 — Earned autonomy (opt-in per site)

```mermaid
flowchart TD
    v2a["Scheduled evaluation:\nMark recommends continue/stop/promote"]
    v2b["Guardrail autopilot:\nMark auto-pauses unhealthy tests"]
    v2c["Next-test queue +\nprogram view in CMS"]
    v2a --> v2b --> v2c
```

### V3 — Autonomous optimization

```mermaid
flowchart TD
    v3a["Always-on page optimization\nwithin customer-set policies"]
    v3b["Autonomous personalization"]
    v3c["No-setup delivery via\nGraph / edge decisioning"]
    v3a --> v3b --> v3c
```

## Key design points

- **In-CMS entry points:** Mark chat panel or buttons ("Suggest ideas", "Create an
  experiment", "Let's start personalizing") — page/content/locale already in context.
- **No-code metrics:** Mark picks success metrics from events already captured via
  Optimizely Tag Manager / web activity tracking; it tells the editor up front if no
  measurable metric exists rather than silently launching.
- **Page + experiment start options:** create without starting, create and start
  immediately, publish with variants live from the first visitor, or test new variations
  against an already-published page (as control).
- **Permissions:** Mark only acts with the signed-in user's existing CMS/FX permissions —
  no new powers granted. Every action is attributed to the approving user in CMS version
  history and FX change history.

## Out of scope (V1)

- CMS PaaS (CMS 12/13) — CMS SaaS only.
- Web Experimentation ↔ CMS integration (separate Q1 2027 discovery).
- New personalization agent logic (owned by Personalization Strategist VT).
- Autonomy without approval (arrives opt-in in V2/V3).
- Experiment types beyond A/B; structural redesigns needing new components; full FX
  reporting inside CMS (CMS shows a summary + links out).

## Top risks

- **Duplicate agent logic** — CRO Manager & Personalization Strategist VTs already touch
  CMS/FX; mitigated by one shared Mark toolset and CMS bridge.
- **Setup stalls CMS-only accounts** with no developer on hand.
- **Metrics still need a developer** if the site doesn't already track an event.
- **FX API auth** may still block reads/writes inside the CMS UI (same blocker as
  CMS-41601) — mitigated by routing through Mark's already-authenticated tools.
- **Low autonomy trust** (customers rated 2.4/5 in the 2026 survey) — mitigated by
  requiring approval at every V1 step.
