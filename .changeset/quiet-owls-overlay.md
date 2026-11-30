---
'@optimizely/cms-sdk': patch
---

[CMS-60283](https://optimizely-ext.atlassian.net/browse/CMS-60283): Fix duplicate preview overlays. Wrap a component in `withEditableRoot()` to put the editor marker on its root element instead of an extra wrapper `div`.
