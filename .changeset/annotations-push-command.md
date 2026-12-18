---
'@optimizely/cms-sdk': minor
'@optimizely/cms-cli': minor
---

Add component annotations. Content type definitions take an optional `annotations` field with `instructions` and typed `labels` (`role`, `intent`, `contentType`) for AI agents; label names autocomplete and typos fail at compile time. The new `annotations push` command sends them to Opal (ADS). `config push` keeps annotations out of the manifest it sends to the CMS.
