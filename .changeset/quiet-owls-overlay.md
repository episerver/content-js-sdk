---
'@optimizely/cms-sdk': patch
---

[CMS-60283](https://optimizely-ext.atlassian.net/browse/CMS-60283): Fix duplicate preview overlays. In edit mode the editor marker now goes on a function component's root element instead of an extra wrapper `div`. Fragments, multiple roots, class and client components keep the wrapper.
