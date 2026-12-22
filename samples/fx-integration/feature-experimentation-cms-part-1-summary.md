# Part 1 --- Feature Experimentation + CMS: Integration Summary

**Source:** *Productizing CMS ↔ Experimentation: Findings* by Joshua,
December 1, 2026.

**Scope:** Part 1 only --- Feature Experimentation (FX) + SaaS CMS,
pages 2--15. This summary focuses on architecture, end-to-end workflow,
technical implementation, key components, data relationships, and
product gaps.

> **Note on Markdown fidelity:** Markdown cannot reproduce ChatGPT's
> interactive UI cards, badges, or exact rendered colors. This export
> preserves the content, section hierarchy, tables, code examples, and
> diagrams using Markdown and Mermaid. Diagram colors are approximated
> with Mermaid styling.

## 1. Executive summary: What is this integration?

The objective is to allow CMS editors to create and manage page
variations in CMS and use **Optimizely Feature Experimentation (FX)** to
decide which variation each visitor should receive.

For example:

-   An editor creates a Help & Support page in CMS.
-   The editor creates two variations: Original and Variation A.
-   The editor wants to run an A/B test.
-   FX decides which variation a visitor should receive.
-   Optimizely Graph retrieves the corresponding CMS content.
-   The website renders that content to the visitor.
-   FX records the experiment impression and collects metrics.

The integration supports two scenarios:

  -----------------------------------------------------------------------
  Scenario                FX rule                 Purpose
  ----------------------- ----------------------- -----------------------
  Experimentation         A/B Test                Randomly distribute
                                                  visitors across
                                                  variations and measure
                                                  performance.

  Personalization         Targeted Delivery       Deliver specific
                                                  variations to visitors
                                                  matching configured
                                                  audiences.
  -----------------------------------------------------------------------

Both scenarios use the same underlying integration architecture:

-   One FX flag per CMS page.
-   One FX variation per CMS page variation.
-   A link between the CMS page and FX flag.
-   The website uses the FX decision to retrieve the correct content
    from Graph.

**Working prototype:** The document describes an actual implementation
built using public APIs and SDKs, not merely a proposed architecture.
However, it explicitly states that the implementation relies on
conventions and workarounds that should eventually become native
platform capabilities.

## 2. High-level architecture

The integration has three main layers.

``` mermaid
flowchart TD
    A["1. CMS Editor Layer<br/>SaaS CMS + UI Extension<br/>Select page variations, experiment mode,<br/>metrics, audiences and traffic allocation"]
    B["2. Integration Layer — OCP<br/>Extension backend<br/>CMS APIs + FX APIs<br/>Page-to-flag mapping storage"]
    C["Feature Experimentation<br/>Flags · Variations · A/B Test rules<br/>Targeted Delivery rules · Audiences · Metrics"]
    D["3. Website Runtime Layer — Next.js<br/>FX JavaScript SDK · Middleware<br/>Visitor decision · URL/cache variation"]
    E["Optimizely Graph<br/>Returns original CMS content<br/>and requested variations"]
    F(["Visitor receives the decided CMS page"])

    A -->|"Extension backend communicates with APIs"| B
    B <--> C
    C -->|"SDK decisions"| D
    D -->|"Variation query"| E
    E --> D
    D --> F

    style A fill:#e0f2f1,stroke:#0d9488,color:#111
    style B fill:#dbeafe,stroke:#2563eb,color:#111
    style C fill:#dbeafe,stroke:#2563eb,color:#111
    style D fill:#ffedd5,stroke:#d97706,color:#111
    style E fill:#ffedd5,stroke:#d97706,color:#111
    style F fill:#dcfce7,stroke:#16a34a,color:#111
```

**Important architectural observation:** The CMS extension and website
runtime do not communicate directly. The extension configures FX once,
and the website independently reads FX decisions on every request.

This separation is central to understanding the integration.

## 3. End-to-end workflow

There are two distinct workflows:

1.  Configuration workflow --- executed when an editor creates or
    modifies an experiment.
2.  Runtime workflow --- executed whenever a visitor requests a page.

### 3.1 Configuration workflow (editor side)

``` mermaid
flowchart TD
    A["1. Open a CMS page"] --> B["2. Select CMS variations<br/>Original · Variation A · Variation B"]
    B --> C["3. Select experiment mode<br/>A/B Test or Personalization"]
    C --> D["4. OCP backend creates/updates FX configuration<br/>Flag · Variations · Rules · Page variables"]
    D --> E["5. Save page-to-flag mapping<br/>in OCP key-value storage"]
    E --> F["6. Wait for FX datafile propagation<br/>CDN, usually 1–2 minutes"]
    F --> G(["Editor sees the configuration as live"])

    style A fill:#e0f2f1,stroke:#0d9488,color:#111
    style B fill:#e0f2f1,stroke:#0d9488,color:#111
    style C fill:#e0f2f1,stroke:#0d9488,color:#111
    style D fill:#dbeafe,stroke:#2563eb,color:#111
    style E fill:#dbeafe,stroke:#2563eb,color:#111
    style F fill:#ffedd5,stroke:#d97706,color:#111
    style G fill:#dcfce7,stroke:#16a34a,color:#111
```

The extension creates **one FX flag per CMS page**, not one flag per CMS
variation.

For example:

  CMS page         CMS variation   FX flag              FX variation
  ---------------- --------------- -------------------- --------------
  Help & Support   Original        `cms_help_support`   `control`
  Help & Support   Test A          `cms_help_support`   `test_a`
  Help & Support   Test B          `cms_help_support`   `test_b`

The mapping between the variation names is exact, including
capitalization, in the current prototype.

### 3.2 Runtime workflow (website side)

This is the most technically important part of the integration.

The website needs to make an FX decision **before retrieving the CMS
page**, because the page content depends on the decision.

``` mermaid
flowchart TD
    A["1. Visitor requests /en/help<br/>Stable visitor ID in cookie"]
    B["2. Middleware makes FX decisions<br/>decideAll() with DISABLE_DECISION_EVENT"]
    C["3. Resolve CMS page<br/>Map URL to content key + locale"]
    D["4. Filter relevant FX decisions<br/>cms_flag = true<br/>cms_key matches current page"]
    E["5. Rewrite internal URL<br/>/en/help/__v_cms_help_support--test_a"]
    F["6. Retrieve CMS content from Graph<br/>getContentByPath()<br/>variation filter + includeOriginal"]
    G["7. Render selected variation<br/>Fall back to original if unavailable"]
    H["8. Record impression in browser<br/>decide() with decision event enabled"]

    A --> B --> C --> D --> E --> F --> G --> H

    style A fill:#f3f4f6,stroke:#64748b,color:#111
    style B fill:#dbeafe,stroke:#2563eb,color:#111
    style C fill:#dbeafe,stroke:#2563eb,color:#111
    style D fill:#dbeafe,stroke:#2563eb,color:#111
    style E fill:#ffedd5,stroke:#d97706,color:#111
    style F fill:#ffedd5,stroke:#d97706,color:#111
    style G fill:#dcfce7,stroke:#16a34a,color:#111
    style H fill:#dcfce7,stroke:#16a34a,color:#111
```

Detailed steps:

1.  **Visitor requests a page.** Example: `/en/help`. The website has a
    stable visitor ID stored in a cookie.
2.  **Middleware makes FX decisions.** The FX SDK reads the project's
    datafile and evaluates flags using the visitor ID and attributes. It
    uses `decideAll()` with `DISABLE_DECISION_EVENT`, so decisions are
    made without sending impressions yet.
3.  **Resolve the CMS page.** Middleware maps the requested URL to the
    CMS content key and locale. It uses a cached list of target page
    URLs.
4.  **Filter relevant FX decisions.** Only decisions with
    `cms_flag = true` and `cms_key` matching the current CMS page are
    used. Other flags unrelated to CMS content are ignored.
5.  **Rewrite the internal URL.** For example, `/en/help` becomes
    `/en/help/__v_cms_help_support--test_a`. The visitor's browser
    address bar remains `/en/help`.
6.  **Retrieve CMS content from Graph.** The CMS SDK calls
    `getContentByPath()` with the selected variation names and
    `includeOriginal: true`. Graph returns the original content and the
    requested variation if it exists.
7.  **Render the selected variation.** The website renders the matching
    variation, falling back to the original page if the variation is
    unavailable.
8.  **Record the impression.** The browser calls FX `decide()` again,
    this time with the decision event enabled. This sends the
    impression, including for the control group.

**Important:** The server-side decision is made before rendering and
caching; the browser-side decision records the impression after the page
is rendered.

## 4. Core technical components and responsibilities

  -----------------------------------------------------------------------
  Component               Responsibility          Important APIs /
                                                  concepts
  ----------------------- ----------------------- -----------------------
  SaaS CMS UI Extension   Provides the editor     Sidebar, Experiments
                          experience.             view

  OCP Backend             Coordinates CMS and FX  CMS APIs, Flags APIs,
                          configuration.          FX APIs

  OCP Storage             Stores the relationship Key-value store
                          between a CMS page and  
                          an FX flag.             

  FX SDK                  Determines which        `decide()`,
                          variation a visitor     `decideAll()`
                          receives.               

  FX Datafile             Supplies the local      Flags, rules,
                          configuration used for  variations, variables
                          decisions.              

  Middleware              Makes decisions before  Request processing, URL
                          page rendering and      resolution
                          caching.                

  CMS SDK                 Retrieves CMS content.  `getContentByPath()`

  Optimizely Graph        Returns original and    `variation.include`,
                          variation content.      `variation.value`,
                                                  `includeOriginal`

  Page Cache              Stores separate         Variation-specific
                          rendered copies per     cache key
                          variation.              

  Browser FX SDK          Records experiment      `decide()` with
                          impressions.            decision events enabled
  -----------------------------------------------------------------------

### 4.1 FX Flag and variables

Each CMS page has one corresponding FX flag.

The prototype uses two special variables:

**`cms_flag` --- Boolean**

Indicates whether this FX flag controls CMS content.

``` json
{
  "cms_flag": true
}
```

**`cms_key` --- String**

Identifies the CMS content item and language.

``` json
{
  "cms_key": "8d4b50f8292745899e08f7f814ed5d43:en"
}
```

Why do we need them?

An FX project can contain many flags, and not every flag controls CMS
content.

The website needs a way to identify:

1.  Is this flag related to CMS content?
2.  Which CMS page does this flag belong to?

`cms_flag` and `cms_key` provide that information.

The extension sets them as flag defaults so that newly created
variations inherit the values.

**Current limitation:** These are ordinary FX variables, not protected
metadata. A developer can accidentally override or delete them,
potentially breaking the integration without any warning.

This is one of the main reasons the document recommends a native
CMS-experiment flag type.

### 4.2 Page-to-flag mapping

The integration needs a relationship between a CMS page and its FX flag.

Currently, this relationship is stored in the OCP application's own
key-value storage.

Example:

``` json
{
  "8d4b50f8...5d43:en": {
    "kind": "experiment",
    "flagKey": "cms_help_support",
    "ruleKey": "cms_help_support_experiment",
    "projectId": "5152837204705280"
  }
}
```

The actual record contains additional information, including:

-   Mode: experiment or personalization.
-   Flag key.
-   A/B rule key.
-   Environment.
-   FX project ID.
-   Target configuration.
-   Display name.
-   Creation date.
-   How the experiment ended.

The storage key is:

`CMS content key + locale`

For example:

`8d4b50f8...5d43:en`

**Why include the locale?**

Because a CMS page can have multiple language versions, and a variation
created for English might not exist in Dutch.

Without the locale, Dutch visitors could be assigned to the English
experiment but receive the Dutch original page. Those visitors would
still be counted in the experiment even though they never saw the
intended variation.

An important design decision: the mapping intentionally does not include
the CMS instance ID. The prototype allows copied content with the same
content key to share an experiment across multiple CMS instances.

This behavior must be explicitly decided in a production design: should
copied pages share the experiment, or should each CMS instance have its
own experiment?

### 4.3 Variation mapping between CMS and FX

This is another important technical dependency.

Currently:

`CMS variation name = FX variation key`

For example:

  CMS variation ID   CMS variation name   FX variation key
  ------------------ -------------------- ------------------
  1001               Original             `control`
  1002               `test_a`             `test_a`
  1003               `test_b`             `test_b`

Graph uses variation names to retrieve content.

The FX SDK returns an FX variation key.

The website passes that key to Graph, which matches the CMS variation by
its name.

There is no mapping table between the two systems.

**Problem:** If someone renames a CMS variation or an FX variation, the
relationship breaks.

The document also identifies reserved names:

-   `on` and `off` are FX's own variation keys.
-   `control` represents the original page.
-   Certain characters are reserved by the implementation's
    URL/cache-key convention.

The recommendation is to associate FX variations with CMS variation IDs
rather than names.

That would remove the fragile dependency on exact string matching.

### 4.4 FX SDK and CMS SDK integration

This is arguably the most important technical finding in the document.

Currently, the two SDKs work independently.

``` mermaid
flowchart TD
    A["Feature Experimentation SDK<br/><br/>Input: FX datafile, visitor ID,<br/>visitor attributes, flag key<br/><br/>Output: variation key, flag variables,<br/>matching rule, decision/impression event"]
    B["CMS SDK<br/><br/>Input: CMS page path, variation filter<br/><br/>Output: original CMS content<br/>and matching variation content"]
    C["Missing connection<br/><br/>FX does not understand CMS pages,<br/>URLs or Graph content.<br/><br/>CMS SDK does not understand FX flags,<br/>visitors or decisions.<br/><br/>Website must implement the integration logic."]
    A --> C
    B --> C

    style A fill:#dbeafe,stroke:#2563eb,color:#111
    style B fill:#ffedd5,stroke:#d97706,color:#111
    style C fill:#fef3c7,stroke:#d97706,color:#111
```

The document identifies five responsibilities that every website
currently has to implement:

1.  Identify which FX flags belong to the requested CMS page.
2.  Convert the FX decision into a Graph variation filter and select the
    correct content.
3.  Record an impression without making inconsistent decisions.
4.  Generate a cache key that separates variations.
5.  Generate a preview link that editors can open.

This is the biggest opportunity for productization.

The preferred solution is to let the CMS SDK reuse the FX SDK's decision
logic through a supported interface.

For example, the document proposes an API concept similar to:

``` javascript
const {
  content,
  decision,
  cacheKey
} = await getContentByPath(path, {
  visitor: {
    id,
    attributes
  }
});
```

The intended responsibilities would be:

-   FX SDK owns bucketing, targeting and impressions.
-   CMS SDK owns content retrieval and variation selection.
-   Graph continues returning content based on variation names.
-   The integration SDK handles the connection.

This is not a proposal to move decisioning into Graph.

**Decisioning should remain in the SDK.** Graph should remain
responsible for content delivery.

### 4.5 Page caching and URL rewriting

This deserves special attention because it's an important production
concern.

Imagine:

-   Visitor A is assigned to the control group.
-   Visitor B is assigned to Variation A.
-   Both request `/en/help`.

If the website caches everything using only `/en/help`, the first
visitor's rendered page could be reused for the second visitor.

That would cause incorrect content delivery and incorrect experiment
attribution.

The prototype solves this by making the internal cache key
variation-specific.

``` mermaid
flowchart TD
    A["Visitor A and Visitor B<br/>Both request /en/help"]
    B["Middleware<br/>FX decides the visitor's variation"]
    C["Visitor A — Control<br/>/en/help/__v_cms_help_support--control<br/>Cache A"]
    D["Visitor B — Test A<br/>/en/help/__v_cms_help_support--test_a<br/>Cache B"]
    A --> B
    B --> C
    B --> D

    style A fill:#f3f4f6,stroke:#64748b,color:#111
    style B fill:#dbeafe,stroke:#2563eb,color:#111
    style C fill:#dcfce7,stroke:#16a34a,color:#111
    style D fill:#dbeafe,stroke:#2563eb,color:#111
```

The internal URL is used for caching, but the visitor continues to see
the original public URL.

There are several additional considerations:

-   A three-arm experiment creates three cached copies.
-   Multiple experiments on one page multiply the number of cache
    copies.
-   The prototype limits the URL to at most three decisions.
-   Internal variation URLs must be validated against the FX datafile.
-   Invalid or fabricated variation URLs are redirected to the normal
    page.
-   Preview links use the same internal URL mechanism.

**Why not just disable caching?**

Because every request would require rebuilding the page, hurting
performance and Core Web Vitals.

**Why not decide in the browser?**

Because the visitor could see the original page first and then see the
variation, causing flicker.

The document's preferred approach is server-side decisioning before the
cache, with separate cache entries per variation.

### 4.6 Impression tracking: Why decide twice?

This is a subtle but very important implementation detail.

The FX SDK sends an impression as part of a decision (`decide()`).

However, the integration needs to make the decision before page
rendering, in middleware.

The problem:

-   Middleware must decide before the cache.
-   The browser should send the impression only when the selected
    variation is actually rendered.
-   The SDK does not provide a public API to report an earlier
    decision's impression separately.

The workaround:

  Stage               FX operation    Decision event
  ------------------- --------------- ----------------
  Server middleware   `decideAll()`   Disabled
  Browser rendering   `decide()`      Enabled

The browser decides again using the same visitor ID and attributes.

This means the server and browser must reach the same decision.

Otherwise, a visitor could see Variation A but be recorded as seeing
Variation B.

The document identifies a need for a public SDK method to report an
already-made decision, rather than making a second decision.

## 5. A/B Test vs Personalization: Actual implementation differences

The document provides a useful comparison of how the editor's two modes
translate into FX rules.

  -----------------------------------------------------------------------
  Dimension               A/B Test                Personalization
  ----------------------- ----------------------- -----------------------
  FX configuration        One A/B rule            One Targeted Delivery
                                                  per variation

  Visitor assignment      Random allocation       Audience-based
                                                  allocation

  Traffic split           Configurable, even by   Configured per delivery
                          default                 

  Audience                Optional                At least one per
                                                  delivery

  Metrics                 At least one required   None

  Results                 Experiment results      No experiment results

  Everyone else           Original page           Original page

  Editor actions          Start, pause, change    Enable/disable, reorder
                          traffic, metrics,       rules, change
                          audiences, variations,  audiences, add/remove
                          end with winner         rules
  -----------------------------------------------------------------------

A few technical details:

**Rule priority**

FX evaluates targeted deliveries from top to bottom. The first matching
delivery wins.

**One mode per CMS page**

The prototype links a page as either an experiment or a personalization,
not both simultaneously.

The reason is that FX evaluates the A/B rule before targeted deliveries.
A running experiment could therefore take visitors who were intended for
personalization.

**Ending an experiment**

The editor has two options:

-   Serve the winning variation to everyone through FX, using a Targeted
    Delivery.
-   Publish the winning variation as the actual CMS page.

This is a useful distinction between experimentation and content
publishing.

## 6. Five major findings and limitations

The document identifies five problems that need platform-level
solutions.

### Finding 1 --- SDK integration

**Priority: High**

Every website must manually connect the FX SDK and CMS SDK.

**Impact:** Duplicated integration code, incorrect decisions, impression
tracking complexity and custom cache-key logic.

**Solution:** One CMS SDK serving call that reuses FX decision logic.

### Finding 2 --- Page-to-flag mapping

**Priority: High**

The relationship between a CMS page and an FX flag is stored in a custom
`cms_key` variable.

**Impact:** Neither CMS nor FX natively understands the relationship.

**Solution:** Platform-owned structured page link, including content key
and locale.

### Finding 3 --- Variation mapping

CMS variations and FX variations are matched by exact name.

**Impact:** Renaming breaks the integration silently; reserved names
create restrictions.

**Solution:** Bind experiment arms to CMS variation IDs.

### Finding 4 --- Audience management

CMS, FX, Web Experimentation and ODP maintain separate audience
definitions.

**Impact:** Duplicated configuration, inconsistent definitions and
results that cannot be reliably compared.

**Solution:** A shared audience list based on ODP real-time segments.

### Finding 5 --- Instance/project connection

CMS instance and FX project connections are configured manually using
pasted credentials.

**Impact:** Wrong project connections, duplicated credential management,
token rate limits and configuration errors.

**Solution:** Connect CMS instances to FX projects centrally through
Opti ID Admin Center.

These are not just UX problems. They affect runtime correctness,
maintainability, security/configuration reliability and scalability.

## 7. Recommended product architecture

The document lists six recommendations in priority order.

  ------------------------------------------------------------------------
                      Priority Recommendation        Responsible area
  ---------------------------- --------------------- ---------------------
                             1 One serving call      FX SDK + CMS SDK
                               using a partly        
                               combined FX/CMS SDK.  

                             2 Native structured     FX + CMS
                               page-to-flag link.    

                             3 Map experiment arms   FX + CMS
                               to CMS variation IDs. 

                             4 Central CMS instance  Opti ID + OCP
                               ↔ FX project          
                               connection.           

                             5 Shared audience       ODP + CMS + FX + WX
                               definitions through   
                               ODP.                  

                             6 Improve CMS APIs and  CMS
                               extension context.    
  ------------------------------------------------------------------------

Recommendation 1 is the preferred direction.

The key idea is to move integration complexity out of individual
websites and into supported platform SDK functionality.

### What would the future architecture look like?

``` mermaid
flowchart TD
    A["CMS Editor<br/>Select page, variations, audience and experiment mode"]
    B["Native platform integration<br/>CMS page linked to FX flag<br/>FX arms linked to CMS variation IDs<br/>Shared audiences · Centralized credentials"]
    C["CMS SDK + FX SDK<br/><br/>One serving API:<br/>getContentByPath(path, { visitor })<br/><br/>Returns content, decision and cache key"]
    D(["Website renders the correct CMS variation<br/>Impression reported when rendered"])

    A --> B --> C --> D

    style A fill:#e0f2f1,stroke:#0d9488,color:#111
    style B fill:#dbeafe,stroke:#2563eb,color:#111
    style C fill:#ffedd5,stroke:#d97706,color:#111
    style D fill:#dcfce7,stroke:#16a34a,color:#111
```

The important boundary is that FX continues owning decisioning, while
CMS continues owning content. The SDK integration orchestrates the two.

## 8. Appendix: SaaS CMS extension platform limitations

The document also records practical problems encountered while building
the extension using OCP and `@optimizely/cms-extensibility-sdk` 1.1.0
(October--November 2026).

These are worth understanding because they affect how the integration
can be implemented.

  -----------------------------------------------------------------------
  Platform limitation                 Current workaround
  ----------------------------------- -----------------------------------
  Extension context only provides     List up to 1,000 versions per
  content key, version, locale and    locale to identify the open
  public URL. It doesn't provide      variation; cache for 20 seconds.
  variation, content type or instance 
  ID.                                 

  No CMS access token provided to     Store a CMS API client and reuse
  extensions.                         one token per installation.

  Only three extension surfaces:      Create variations in Visual
  sidebar, view and property editor.  Builder, then select them from the
                                      extension sidebar.

  Extensions cannot open new browser  Copy links to clipboard.
  tabs because of iframe sandbox      
  restrictions.                       

  Reading unsaved settings can throw  Handle empty settings safely.
  errors.                             

  Only one settings form per app per  Build configuration inside the
  OCP account.                        extension itself.

  Registered app name cannot be       Create a new app ID.
  changed through the manifest.       

  Property editor bindings are        Configure and document them per
  configured individually in the CMS  instance.
  UI.                                 
  -----------------------------------------------------------------------

The most significant gaps from an integration-development perspective
are:

1.  Missing CMS instance ID and variation information in extension
    context.
2.  No native CMS token management for extensions.
3.  No API for creating CMS variations.
4.  Limited extension UI capabilities.

## 9. My technical takeaways

If I were breaking this document down into implementation workstreams
for the CMS team, I would group it into these six areas:

  -----------------------------------------------------------------------
  Workstream                          What needs to be implemented
  ----------------------------------- -----------------------------------
  Editor integration                  CMS UI extension to configure
                                      experiments and personalization.

  FX configuration                    Create flags, variations, A/B rules
                                      and targeted deliveries through FX
                                      APIs.

  Content relationship                Maintain native CMS page-to-flag
                                      and variation-to-arm mappings.

  Runtime integration                 SDK decisioning, Graph content
                                      retrieval and impression tracking.

  Performance                         Server-side decisioning,
                                      variation-specific caching and
                                      preview support.

  Platform infrastructure             Instance/project linking,
                                      credentials and shared audiences.
  -----------------------------------------------------------------------

### Five things I would pay particular attention to

**1. The CMS SDK integration is the biggest technical opportunity.**

Currently, every customer website has to write integration code between
FX and Graph. A native SDK capability could eliminate most of this
duplication.

**2. Page identity and variation identity should be first-class platform
concepts.**

Avoid using arbitrary string variables and variation names as the
relationship between CMS and FX.

Prefer structured references:

-   CMS content key + locale → FX flag.
-   CMS variation ID → FX variation/experiment arm.

**3. Caching must be part of the integration design, not an
afterthought.**

Making the decision before the cache and providing a stable
variation-specific cache key are essential for server-rendered CMS
pages.

**4. Impression tracking must be accurate.**

The visitor should be counted against the variation they actually saw,
not simply the variation selected by an earlier server-side decision.

**5. Configuration and runtime should have clear ownership boundaries.**

-   CMS owns content and content variations.
-   FX owns flags, rules, bucketing and experimentation.
-   OCP extension coordinates editor-side configuration.
-   The SDK integration connects runtime decisioning to CMS content
    delivery.
-   Opti ID/Admin Center owns the instance-level connection.

## 10. Important technical terminology --- quick reference

  -----------------------------------------------------------------------
  Term                                Meaning in this integration
  ----------------------------------- -----------------------------------
  FX                                  Feature Experimentation

  WX                                  Web Experimentation (not covered in
                                      this summary)

  OCP                                 Optimizely Connect Platform,
                                      hosting the extension backend

  Flag                                Identifies the feature/experiment
                                      being evaluated

  Variation                           A possible result of a flag
                                      decision

  Arm                                 One variation in an experiment,
                                      including control

  Control                             Original CMS page

  A/B rule                            FX rule that randomly allocates
                                      eligible visitors to experiment
                                      variations

  Targeted Delivery                   FX rule that delivers a variation
                                      to matching audiences

  Datafile                            Configuration used by the SDK to
                                      evaluate flags

  Decision                            The result of evaluating a flag for
                                      a visitor

  Impression                          Event recording that a visitor was
                                      assigned to an experiment variation

  Graph                               Retrieves CMS content and
                                      variations

  Cache key                           Identifies a separately cached
                                      version of a page

  `cms_key`                           Custom variable linking an FX flag
                                      to a CMS content key and locale

  `cms_flag`                          Custom variable identifying an FX
                                      flag as controlling CMS content
  -----------------------------------------------------------------------

------------------------------------------------------------------------

## Final summary: The whole integration in one picture

``` mermaid
flowchart TD
    A["EDITOR CONFIGURATION<br/><br/>CMS Editor selects page variations<br/>and configures A/B Test or Personalization"]
    B["OCP EXTENSION BACKEND<br/><br/>Creates FX flags and rules<br/>Stores page-to-flag relationship"]
    C["WEBSITE RUNTIME<br/><br/>1. FX SDK decides visitor variation<br/>2. Middleware resolves CMS page<br/>3. Cache key separates variation<br/>4. CMS SDK retrieves content from Graph<br/>5. Browser records impression"]
    D(["Visitor sees the correct CMS variation"])

    A -->|"Configure"| B
    B -->|"FX datafile propagates to website"| C
    C --> D

    style A fill:#e0f2f1,stroke:#0d9488,color:#111
    style B fill:#dbeafe,stroke:#2563eb,color:#111
    style C fill:#ffedd5,stroke:#d97706,color:#111
    style D fill:#dcfce7,stroke:#16a34a,color:#111
```

**My overall interpretation:** This document is primarily an integration
productization proposal, rather than just a guide to building an A/B
testing extension.

It demonstrates that CMS + FX integration is technically possible today,
but the current implementation pushes too much responsibility onto the
website and extension developer.

The central product direction is to make CMS content experimentation a
native capability: editors configure experiments in CMS, FX handles
decisions, and the CMS SDK handles content delivery without every
customer having to build their own integration bridge.

*Note: The SDK versions, API behaviors and platform limitations above
are those documented in the December 1, 2026 findings. They should not
automatically be treated as current product specifications.*
