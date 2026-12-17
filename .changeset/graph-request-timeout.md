---
'@optimizely/cms-sdk': patch
---

[CMS-59045](https://optimizely-ext.atlassian.net/browse/CMS-59045): Add a Graph request timeout (`requestTimeout`, default 30 s) and stop the shared section-types
lookup from stalling content fetches: a lookup slower than 3 s is skipped for that call.
