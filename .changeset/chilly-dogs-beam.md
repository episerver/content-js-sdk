---
'@optimizely/cms-cli': minor
---

[CMS-58099](https://optimizely-ext.atlassian.net/browse/CMS-58099): `deploy` runs the project's build script before packaging so build errors fail before
uploading; `--no-build` skips it.
