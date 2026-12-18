# Research: getItems Sort Option

## R1: Where to sort

**Decision**: Use the `orderBy` argument on the type inside `_link(type: ITEMS)`.

**Rationale**: Introspection shows types inside `_link` accept `orderBy`, `where`, `limit`, `skip` and `cursor`. Sorting in Graph composes with paging; sorting on the client doesn't.

## R2: Why property sorting needs `type`

**Decision**: Property sorts query the concrete content type inside `_link`, not `_Page`.

**Rationale**: `_PageOrderByInput` only has `_ranking`, `_modified`, `_minimumScore`, `_semanticWeight`, `_itemMetadata`, `_changesetMetadata` and `_metadata`. No content-type properties exist on `_Page`, which is why typed `orderBy` on properties failed with HTTP 400 (CMS-61489).

## R3: Which properties are sortable

**Decision**: Only `string`, `integer`, `float`, `boolean` and `dateTime` properties with `indexingType` `queryable` or `searchable`.

**Rationale**: On a live instance, scalar properties with the default indexing type are absent from `<Type>OrderByInput`. Graph's docs confirm that an omitted `indexingType` means retrieve-only, and that `queryable` and `searchable` are both sortable. Rich text, links, URLs and content references do appear in `OrderByInput`, but with nested input shapes that don't sort meaningfully, so they are excluded.

## R4: Stable order

**Decision**: Append `_metadata.key ASC, _metadata.locale ASC` as tie-breakers. Each language version of a child shares its key, so the key alone is not unique when `locales` lists several.

**Rationale**: Graph's docs recommend sorting by a unique field for stable skip/limit paging. Without it, children with equal values can swap places between requests and appear on two pages.

**Constraint**: `orderBy` is a single input object, so `_metadata` can appear only once and its keys must be contiguous. The tie-breaker joins the `_metadata` group, so it is only last when that group is last or absent.

## R5: Paging

**Decision**: Skip/limit in pages of 100: the first page, then the rest in parallel using its `total`.

**Rationale**: Graph's default `limit` is 20 and its maximum is 100. Introspection lists `cursor` on types inside `_link`, but Graph's docs say not to use cursors with `_link` or `_children`, so skip/limit is the only option.

**Constraint**: Skip/limit only reaches Graph's first 10,000 hits, so `getItems` stops there. Pages after the first are requested five at a time, to stay clear of rate limits.

## R6: Null values

**Decision**: Leave null ordering to Graph.

**Rationale**: The client-side nulls-last regroup from the first version would break paging, because it can only reorder within a page. Verified on a live instance: Graph puts children without a value last, both ASC and DESC.

## R9: Changing `indexingType` on existing content

**Finding**: After pushing a content type with a property changed to `queryable`, sorting by it works on content published before the push, without republishing (verified 2026-12-17).

## R7: Raw `orderBy` option

**Decision**: Remove it (unreleased).

**Rationale**: It exposed Graph's input shape, accepted property paths that fail on `_Page`, and duplicated what `request()` already offers for custom queries.

## R8: One implementation for both paths

**Decision**: A single `getItems` in `items.ts`, with an `ItemsSelection` per path (query, `_link` field, finishing step). The children query is a third kind of `PlatformAdapter.contentQuery`.

**Rationale**: Option resolution, paging and the missing-parent check are identical for both paths. Only the query and post-processing differ.
