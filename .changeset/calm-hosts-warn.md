---
'@optimizely/cms-sdk': patch
---

[CMS-56292](https://optimizely-ext.atlassian.net/browse/CMS-56292): Normalize `query.host` before matching it in Graph (bare host gets `https://`; case, path and
trailing slash are dropped), and log one warning per host when a path lookup with a host finds
nothing.
