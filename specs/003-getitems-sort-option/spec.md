# Feature Specification: getItems Sort Option

**Feature Branch**: `feature/CMS-58287-getItems-sort`

**Created**: 2026-11-02

**Revised**: 2026-12-17 (CMS-58287 follow-up, replaces the `orderBy` option shipped in PR #639)

**Status**: Implemented

**Input**: "We lack a proper way to consistently sort incoming items, and that is a problem a lot of customers are likely to come across. We want a simple-to-use API as part of `getItems`, or connected to it, that produces consistent results, with enough customization for the most common sorting patterns."

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Children in the order editors set (Priority: P1)

As a developer building navigation, I want `getItems` to return child pages in the order editors arranged them in the CMS, without passing any option, so that menus match the page tree.

**Why this priority**: It is the most common need, and before this feature the order was undefined unless the caller knew Graph's `orderBy` input shape.

**Independent Test**: Call `getItems('/parent')` and check the query sorts by `_metadata.sortOrder` ascending, then `_metadata.key` and `_metadata.locale`.

**Acceptance Scenarios**:

1. **Given** a parent with children whose sortOrder values are 3, 1, 2, **When** `getItems` is called without `sort`, **Then** the children come back as 1, 2, 3
2. **Given** two children with the same sortOrder, **When** `getItems` is called twice, **Then** they come back in the same relative order both times

---

### User Story 2 - Sort by a metadata field (Priority: P1)

As a developer, I want to sort children by display name, published, created or last-modified date, in either direction, with one short option.

**Independent Test**: Call `getItems` with `sort: 'displayName'` and with `sort: { by: 'published', direction: 'DESC' }`, and check the `orderBy` argument.

**Acceptance Scenarios**:

1. **Given** children named "Zebra", "Apple", "Mango", **When** `sort: 'displayName'` is passed, **Then** they come back as "Apple", "Mango", "Zebra"
2. **Given** children published on different dates, **When** `sort: { by: 'published', direction: 'DESC' }` is passed, **Then** the newest comes first
3. **Given** `sort: [{ by: 'published', direction: 'DESC' }, 'displayName']`, **Then** children published at the same time are ordered by display name

---

### User Story 3 - Children of one content type, sorted by its properties (Priority: P2)

As a developer building a listing, such as the latest articles under a news page, I want to fetch only children of one content type, with all their properties, sorted by one of those properties.

**Independent Test**: Call `getItems('/news', { type: ArticlePage, sort: { property: 'publishDate', direction: 'DESC' }, limit: 5 })` and check the query asks for `ArticlePage` inside `_link` with its fragment, sorted by `publishDate`.

**Acceptance Scenarios**:

1. **Given** a news page with article and other children, **When** `type: ArticlePage` is passed, **Then** only articles come back, typed as `ContentProps<typeof ArticlePage>`
2. **Given** `sort: { property: 'publishDate', direction: 'DESC' }`, **Then** articles come back newest first
3. **Given** `limit: 5`, **Then** at most five articles come back
4. **Given** the typed client, **When** `typed.article.getItems('/news', { sort: { property: 'publishDate' } })` is called, **Then** it behaves as if `type: ArticlePage` were passed

---

### Edge Cases

- **More than 100 children**: Graph returns at most 100 per request. The SDK fetches every page of children unless `limit` is set, five pages at a time.
- **More than 10,000 children**: Graph's skip/limit stops there, and `_link` doesn't support cursors, so the first 10,000 in sort order are returned.
- **Equal sort values**: the SDK appends `_metadata.key ASC, _metadata.locale ASC` (unique together, since language versions share a key), so order is stable across requests and pages never overlap. Graph takes all metadata fields as one `_metadata` group, so the tie-breakers can't be added when a property key follows the metadata keys; the docs advise putting property keys first for more than 100 children.
- **Metadata keys split by a property key** (`['displayName', { property: 'title' }, 'published']`): throws, because Graph's single `_metadata` input object can't express that order.
- **Property sort without `type`**: throws.
- **Property that doesn't exist, isn't a scalar, or isn't `queryable`/`searchable`**: throws, naming the fix. Graph leaves default-indexed properties out of `<Type>OrderByInput`.
- **Unregistered `type`**: throws `GraphMissingContentTypeError`.
- **Parent that doesn't exist**: returns `null`. **Parent without children**: returns `[]`.
- **Null values**: Graph puts them last in either direction (verified on a live instance, 2026-12-17).
- **Case**: Graph sorts text such as `displayName` case-insensitively (verified).

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: `getItems` MUST accept an optional `sort`: one sort key or an array of them.
- **FR-002**: A sort key MUST be a metadata field name (`sortOrder`, `displayName`, `published`, `created`, `lastModified`), `{ by, direction? }`, or `{ property, direction? }`. Direction is `'ASC'` or `'DESC'` and defaults to `'ASC'`.
- **FR-003**: Without `sort`, or with an empty array, children MUST be sorted by `sortOrder` ascending.
- **FR-004**: The SDK MUST append `_metadata.key ASC, _metadata.locale ASC` as tie-breakers whenever the metadata group is last or absent.
- **FR-005**: Sorting MUST happen in Graph, through the `orderBy` argument, not on the client.
- **FR-006**: Sort fields, properties and directions MUST be validated before they are written into the query text.
- **FR-007**: `getItems` MUST fetch every child, up to Graph's 10,000, in pages of 100 with at most five requests at a time, unless `limit` is set. `limit` MUST be a positive integer.
- **FR-008**: `getItems` MUST accept `type` (a content type or its key). With it, the SDK queries that type inside `_link(type: ITEMS)` with its fragments, forms and taxonomy, and returns full content.
- **FR-009**: `{ property }` keys MUST only be accepted with `type`, and only for `string`, `integer`, `float`, `boolean` and `dateTime` properties whose `indexingType` is `queryable` or `searchable`. TypeScript MUST restrict the property names accordingly.
- **FR-010**: The typed client's `getItems` MUST pass its content type as `type`.
- **FR-011**: The raw Graph-shaped `orderBy` option (unreleased) MUST be removed.
- **FR-012**: Typed `getItems` MUST work on both SaaS and PaaS, through the platform adapter.

### Key Entities

- **ItemsSortField**: `sortOrder`, `displayName`, `published`, `created`, `lastModified`
- **ItemsSortKey**: a field name, `{ by, direction? }` or `{ property, direction? }`
- **ItemsSort**: one `ItemsSortKey` or an array of them
- **SortableProperty\<T\>**: the property names of content type `T` that Graph can sort by

## Success Criteria *(mandatory)*

- **SC-001**: A navigation menu in editor order needs no options.
- **SC-002**: The same call returns children in the same order every time, including across pages of 100.
- **SC-003**: Sorting by a property the instance can't sort by fails before any request, with a message that says how to fix it.
- **SC-004**: `docs/reference/graph-client.md`, `docs/guides/navigation.md` and `docs/reference/cli.md` describe the option.

## Clarifications

### Session 2026-12-16

- Q: Default order? → A: `sortOrder` ascending.
- Q: Keep the raw `orderBy` as an escape hatch? → A: No, drop it. `request()` covers custom queries.
- Q: Should `type` return the real properties? → A: Yes.
- Q: Paging? → A: Fetch every child; `limit` caps it. Keep the array return.
- Q: Property sort syntax? → A: `{ property: 'x' }`, separate from `{ by: 'published' }`.

## Assumptions

- Verified on a live instance: concrete types inside `_link` accept `orderBy`, `where`, `limit`, `skip` and `cursor`; `_PageOrderByInput` has no content-type properties; default-indexed scalar properties are absent from `<Type>OrderByInput`.
- Graph's docs: an omitted `indexingType` means retrieve-only; `queryable` and `searchable` are sortable; `limit` defaults to 20, with a maximum of 100; skip/limit reaches the first 10,000 hits; cursors don't work with `_link`.
- `getPath` keeps its own top-to-bottom order and takes no `sort`.
