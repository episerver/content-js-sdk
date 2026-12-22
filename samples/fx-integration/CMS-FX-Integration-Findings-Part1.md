# Productizing CMS ↔ Experimentation — Part 1 summary

Summary of **Part 1** ("Feature Experimentation + CMS") from *Productizing CMS ↔
Experimentation* (Optimizely, December 1, 2026, by Joshua). Source:
`Productizing CMS - Experimentation findings (Optimizely) 2.pdf`, pages 2–15. Part 2 (Web
Experimentation + CMS) is out of scope for this summary.

## Context

Optimizely built a working integration between Optimizely CMS and Feature Experimentation
(FX) entirely from public SDK/API parts — no private APIs. It runs on their demo estate
(eight SaaS CMS instances, two FX projects across two FX accounts) via a SaaS CMS UI
extension called "Feature Experimentation."

- **What an editor does:** picks a page's CMS variations and one of two modes:
  - **Experiment** — add metrics, audiences and a traffic split; the extension creates an
    FX A/B rule, shows results, and ends the test by serving the winner or publishing it.
  - **Personalization** — say which audiences get which variation; the extension creates
    one FX targeted delivery per variation. Nothing is measured.
  - Either way, the page gets **one FX flag** with **one FX variation per CMS variation**.
- **What the site does:** a Next.js site decides the flags server-side per request, asks
  Optimizely Graph for the page by variation key, fires the impression where the variation
  renders, and caches a separate copy of the page per variation.
- **Terms:** an *arm* is one variation in a test (control = the original page). A *CMS
  variation* is a page variation in the CMS; an *FX variation* is a variation of a flag.

This build is explicitly a prototype — the goal is for Optimizely's product team to build
this natively into the platform. Every workaround described below is a gap the platform
should close, not a pattern to preserve.

## How the integration works

One FX flag per page carries the experiment or personalization. The extension writes it
once, from the editor; the site reads it on every request. The editor side and the site
side never talk to each other directly — they're joined only through the flag and FX's
datafile.

**Editor side (once per page):**

1. Editor picks variations, metrics, audiences and traffic in the CMS panel.
2. The extension's OCP backend checks readiness and writes the flag to FX: key
   `cms_flag`/`cms_key`, variations named after the CMS variations, as an A/B rule or
   targeted deliveries.
3. It saves a link record on OCP (page key + locale → flag, rule, project, how the test
   ended).
4. The change reaches the site via the FX datafile (CDN), usually within a minute or two.

**Site side (every request):**

1. **Decide** — middleware decides every flag from the datafile for the visitor's cookie
   id.
2. **Resolve page** — map the URL path to a content key, using a cached list of target
   URLs.
3. **Keep, rewrite** — keep only decisions whose `cms_key` names this page; rewrite the
   internal URL to include the decision (e.g. `/en/help/__v_cms_help_support--test`),
   without changing the visible address bar.
4. **Fetch page** — query Graph filtered by the decided variation, with the original as
   fallback.
5. **Impression** — the rendering component decides again in the browser with the
   tracking event turned on (the SDK only sends impressions as part of a `decide` call).

Going live (a new/started test, or an enabled personalization rule) takes effect once the
next datafile reaches the site — usually a minute or two; the panel polls until it does.

## Finding 1 — The glue code between FX and Graph

**Problem:** the FX SDK returns a variation key for a visitor; Graph returns content for a
variation *name*. Neither product knows the other exists, so every site has to carry the
decision across the gap by hand, and report it back for tracking.

What each product does and doesn't know:

| Product | Takes in | Gives back | Doesn't know |
|---|---|---|---|
| FX SDK | datafile, visitor id, flag key(s) | variation key, on/off, variables, matched rule (and sends the impression) | pages, URLs, content, caching |
| Graph | a content query with a variation filter (`ALL`/`NONE`/`SOME` + names) | matching versions, plus the original if requested | flags, visitors, decisions — a variation is just a name |
| CMS SDK | a path + the same variation input (`getContentByPath`) | the items Graph returned, as a list | which of them to render |

Graph matches variation names **exactly** — wrong case or a name the page lacks silently
returns nothing (or only the original).

**Why sites rewrite URLs:** pages are cached by URL, and a cache serves one stored copy to
everyone. An experiment needs two visitors on the same URL to see different content, so
every mitigation has a cost:

| Approach | Cost |
|---|---|
| Stop caching tested pages | Every view rebuilt from scratch — hurts load time/Core Web Vitals |
| Cache per visitor (by cookie) | Equivalent to not caching at all |
| Decide in the browser after the cached page loads | Visible flicker (original → variation) |
| **Store one copy per variation (what they do)** | Decision must happen before the cache is hit; cache fragments — many experiments × variations gets expensive |

Their approach: middleware decides before the cache and rewrites the internal URL to
embed the decision, so each variation gets its own cache entry, while the visitor's
address bar stays unchanged. Consequences of this design:
- Stored copies multiply (they cap it at 3 decisions per URL, and skip flags that don't
  drive CMS content).
- The internal URL is a real, guessable URL — every segment must be validated against the
  datafile to stop cache-filling junk requests. The same URL doubles as a preview link.
- A shared cached copy can't track anyone itself, so the site must decide a second time
  (with tracking on) in the browser when the arm renders.
- Decisions must be made from only the request (cookie, browser, URL) — no network call —
  which is why middleware needs a cached list of targeted URLs.

**Five pieces of code every site has to write**, and what would remove each:

| The site has to | Because | What would remove it |
|---|---|---|
| Find the flags belonging to this page | No API ties a flag to a page; must decide *every* flag and filter by `cms_key` | A page link in the datafile + an SDK call that decides by content key/language |
| Turn the decision into a Graph filter, then pick the item | Graph matches by name; `includeOriginal` returns items in a varying order | CMS SDK should pick the right item itself |
| Decide twice to count a visitor once | The SDK only sends an impression as part of `decide`; no "report an already-made decision" call | A public SDK call to report an earlier decision |
| Invent a cache key | The SDK has no caching concept | A stable cache-key string on the decision |
| Invent a preview link | `setForcedDecision` exists but nothing ties it to a shareable URL | A signed preview link per arm |

They also hit an SDK bug: FX JS SDK 6.4.0's Node dispatcher miscounts `Content-Length` for
non-ASCII event bodies (e.g. "£150"), silently dropping those event batches.

**Their preferred recommendation:** partly merge the FX and CMS SDKs behind one call — FX
keeps owning bucketing/targeting/impressions, the CMS SDK owns content:

```ts
// proposed
const { content, decision, cacheKey } = await getContentByPath(path, {
  visitor: { id, attributes },
});
```

This call would decide only the flags linked to the page, pick "this variation or the
original" itself, report the decision instead of deciding twice, and return a stable
cache key — with a documented pattern for where to cache.

## Finding 2 — The page-to-flag link is just a string

**Problem:** nothing but a flag variable (`cms_key`, formatted `contentKey:locale`) ties a
page to its flag. FX doesn't know the page exists; the CMS doesn't know the flag exists;
the site joins the two on every request.

- `cms_flag: true` marks a flag as CMS-driven (vs. a component-level flag decided in the
  browser).
- `cms_key` names the page as `key:locale` — written automatically by the extension.
- The actual link record (mode, flag key, rule key, project id, how the test ended) is
  stored in the **extension's own OCP key-value store**, keyed by page key + locale — not
  in the CMS and not in FX. Only this extension can read it; a separate extension (e.g.
  "Page performance") has to fall back to listing every flag and filtering by `cms_key`.
- The record belongs to the *install*, not the page — it isn't versioned, exported, or
  copied with the page.
- Locale matters: a test on the English version doesn't exist for other locales, so the
  link must include it (otherwise a non-English visitor gets bucketed but Graph falls back
  to the original, polluting results).
- No site/instance qualifier is included *by design*: content keys are unique only within
  one CMS instance, but copied content keeps its key across instances, so one flag
  deliberately runs on every copy of a page across instances.

Looking up the rule for a page costs real API calls today (measured Dec 1, 2026): up to 9
calls on a cold sidebar open, ~3 Flags API calls per linked page in the full Experiments
view, and a full flag list scan for extensions with no link store — mitigated with a
20-second cache and one shared token per install.

**What goes wrong:** a URL can't be the link (multiple URLs per page, renames/moves break
silently); content keys aren't globally unique; the site must build its own path-to-key
lookup before deciding; and nothing in either product's UI shows the link exists.

**Recommendation:** the platform should own one structured link record — "this item +
language is in flag X" — created by editor actions, readable by CMS/FX/SDK, shown
read-only in both UIs. Candidate owners: the FX datafile (fits the SDK-call direction from
Finding 1 best) or CMS page metadata (versioned/exported with the page). Whichever owns
it, the other should read it via API rather than keep its own copy, and the site still
needs a path→content-key lookup before it decides (ideally provided by the datafile or
the CMS SDK's serving call).

## Finding 3 — Flag variables are doing a metadata job, and names must match exactly

**Problem:** FX has no concept of "this flag is a CMS experiment on that page," so that
meaning is smuggled into ordinary flag *variables* — which were designed to carry
per-variation content settings, not identity/metadata. Anyone editing the flag in the FX
UI can break the link with no warning.

- CMS variation name **must exactly equal** the FX variation key, including case — there's
  no mapping table.
- `control` is reserved for the original page; `off`/`on` are reserved by FX; characters
  used in the site's cache-key encoding (e.g. `--`) are also off-limits. The extension can
  only reject bad names *after* the editor has already created them in Visual Builder.
- Because flag variables can be overridden per variation, the "this is a CMS flag" marker
  or the page link can silently differ between arms of the same test (this actually
  happened with their `savings_offer` test).
- FX can't search/filter by variable value, can't validate them, and can't warn when a
  page is deleted or a variable is removed.
- Renaming a convention has no migration path — it means hand-editing every flag and
  variation and clearing every override.

**Recommendation:** a first-class "CMS experiment" flag type, with the page link as a
structured read-only field the CMS manages, and arms that reference CMS variation **ids**
instead of matching by name (ties into Finding 2's and Recommendation 3).

## Finding 4 — Every product keeps its own audience definitions

**Problem:** to target one visitor group ("mortgage visitors") across CMS, FX and Web
Experimentation, a team has to define it four separate times (ODP, FX project, WX
project, and an FX targeted delivery, since SaaS CMS has no targeting of its own) — and
nothing keeps the copies in sync.

Audience support by product:

| Product | Where defined | ODP real-time segments? |
|---|---|---|
| FX | Per project, as attribute conditions | Yes, once ODP integration is on per project |
| Web Experimentation | Per project, its own conditions | Yes, via its own separate integration |
| ODP | Real-time segments on customer data/behavior | Source of truth |
| SaaS CMS | No audiences of its own (CMS 13 has visitor groups) | No — only reachable via an FX rule or custom code |

Both an experiment (A/B rule) and a personalization (one targeted delivery per audience,
using FX's rollout mechanism) reach the page through the **same flag** and the **same
site code** — the difference is just which FX rule type is behind it. FX checks a flag's
A/B rule before its targeted deliveries, so a page is linked as one mode or the other, not
both.

**What goes wrong:** definitions drift apart (their own estate had three different
definitions of "mortgage visitors"); FX and WX test results on "the same audience" aren't
actually comparable; every new project starts from zero; the CMS's audience picker can
only show one FX project's audiences; and nobody can see how many of a page's visitors an
audience actually covers.

**Recommendation:** one shared audience list, defined once on ODP real-time segments and
usable as-is across FX, WX and CMS, with the CMS editor's picker showing it natively
(including reach/health indicators, e.g. "matched 0 visitors from this site").

## Finding 5 — Connecting a CMS instance to an FX project is manual and unchecked

**Problem:** each extension install stores its own pasted FX token, SDK key, and CMS API
client credentials, and nothing validates that they actually belong to the same CMS
instance/FX project/site.

- Settings and a CMS access token are stored per-install, in OCP's settings/secrets
  stores.
- Nothing stops an install from pointing at the wrong FX project (e.g. after a project
  move) or holding another instance's CMS credentials — no UI surfaces the mismatch.
- OCP's App Directory only gives **one settings form per app per OCP account**, so a
  second CMS instance under the same account can't be configured there — they had to
  build their own in-extension setup form.
- Every extension has to fetch and manage its own CMS token, hitting the token endpoint's
  rate limit.
- Setup requires out-of-band knowledge (which OCP account manages the instance, found via
  CLI; enabling the UI-extensions beta setting per instance).

**Recommendation:** link a CMS instance to an FX project/environment once, centrally, in
the Opti ID Admin Center; hand every extension a pre-scoped CMS + FX token for that link,
so settings follow the instance and a mismatch becomes visible.

## Recommendations (priority order)

| # | Recommendation | Removes | Owner |
|---|---|---|---|
| 1 | **(Preferred)** One serving call from a partly combined SDK — the CMS SDK reuses FX's decision logic end-to-end (decide → fetch → impression → cache key) | The 5 pieces of glue code (Finding 1) | FX SDK, CMS SDK |
| 2 | A first-class, platform-owned page↔flag link, carried in the FX datafile and shown read-only in both UIs | `cms_key` convention, path-to-key lookups, label variables, manual migrations (Findings 2–3) | FX, CMS |
| 3 | Arms bound to CMS variation **ids**, with "original page" as an explicit arm | Exact-name matching and rename breakage (Finding 3) | FX, CMS |
| 4 | Connect a CMS instance to an FX project once, via Opti ID Admin Center, with scoped tokens | Pasted keys, mismatched installs, one-form-per-account limit (Finding 5) | Platform (Opti ID, OCP) |
| 5 | One shared audience list, defined on ODP, usable natively in FX/WX/CMS | Duplicate audience setup and drift (Finding 4) | ODP, CMS, FX, WX |
| 6 | Close CMS API/extension context gaps (create variations by API; expose the open variation + instance id to extensions) | Visual Builder round-trips, extra lookup calls (Appendix) | CMS |

## Appendix — Platform gaps hit while building the extension

All observed on SaaS CMS UI extensions (OCP, beta; `@optimizely/cms-extensibility-sdk`
1.1.0), October–November 2026:

| Gap | Workaround used |
|---|---|
| Extension context only gives key, version, locale, public URL (no variation/content-type/instance id) | List up to 1,000 versions per locale and match; cache 20s |
| No CMS token issued to extensions | One shared token per install, stored in secrets |
| Only 3 extension surfaces (sidebar, view, property editor) — can't extend the native Variations menu | Create variations in Visual Builder, then add from the sidebar |
| Extensions can't open new tabs (sandboxed iframe, no `allow-popups`) | Links copy themselves to the clipboard on click |
| Reading unsaved settings throws on a fresh install | Wrap every settings read and treat failure as empty |
| One settings form per app per OCP account | Built a setup form inside the extension itself |
| Registered app display name can't be changed after the fact | Only a new app id renames it |
| Property editors bind per-property in the CMS UI only, not via the content-type API | Documented manually, per instance |
