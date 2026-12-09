---
'@optimizely/cms-sdk': minor
'@optimizely/cms-cli': patch
---

Add an optional `annotations` field to content type definitions, with `instructions` and typed `labels` (`role`, `intent`, `contentType`) for AI agents. Label names autocomplete and typos fail at compile time. The CLI keeps `annotations` out of the manifest it sends to the CMS.
