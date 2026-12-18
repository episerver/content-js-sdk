# Data Model: getItems Sort Option

All types live in `packages/optimizely-cms-sdk/src/graph/itemsOptions.ts`.

## ItemsSortField

| Value | `orderBy` path | Notes |
|-------|----------------|-------|
| `'sortOrder'` | `_metadata.sortOrder` | Order set by editors. The default |
| `'displayName'` | `_metadata.displayName` | Page name |
| `'published'` | `_metadata.published` | First publish time |
| `'created'` | `_metadata.created` | Creation time |
| `'lastModified'` | `_metadata.lastModified` | Last change |

## OrderDirection

`'ASC' | 'DESC'`, written into the query as the Graph enum of the same name. Defaults to `'ASC'`.

## ItemsSortKey\<TProperty\>

| Form | Meaning |
|------|---------|
| `ItemsSortField` | That field, ascending |
| `{ by: ItemsSortField; direction?: OrderDirection }` | That field, in that direction |
| `{ property: TProperty; direction?: OrderDirection }` | A property of the `type` option. `TProperty` is `never` without `type` |

## ItemsSort\<TProperty\>

One `ItemsSortKey` or a `ReadonlyArray` of them. Earlier keys take priority.

## SortableProperty\<T\>

The keys of `T['properties']` whose definition has:

| Constraint | Values (constants in `itemsOptions.ts`) |
|------------|------------------------------------------|
| `type` | `SORTABLE_PROPERTY_TYPES`: `string`, `integer`, `float`, `boolean`, `dateTime` |
| `indexingType` | `SORTABLE_INDEXING_TYPES`: `queryable`, `searchable` |

The same constants drive the runtime check in `itemsSort.ts`.

## Options

| Type | Fields |
|------|--------|
| `GraphGetLinksOptions` | `GraphQueryOptions` + `locales?` (also used by `getPath`) |
| `GraphGetItemsOptions` | `GraphGetLinksOptions` + `sort?: ItemsSort` + `limit?: number` |
| `GraphGetTypedItemsOptions<T>` | `GraphGetLinksOptions` + `type: T` + `sort?: ItemsSort<SortableProperty<T>>` + `limit?: number` |

## Internal

| Name | File | Role |
|------|------|------|
| `ResolvedSortKey` | `itemsSort.ts` | `{ scope: 'metadata' \| 'property'; field; direction }` after validation |
| `toOrderByClause(sort, contentType?)` | `itemsSort.ts` | Validates and serializes a sort into the `orderBy` literal |
| `fetchAllPages(fetchPage, maxItems)` | `paging.ts` | First page, then the rest in parallel. `null` when the parent is missing |
| `ItemsSelection` | `items.ts` | Query, `_link` field and finishing step for the untyped or typed path |
| `QueryKind` | `util/cache.ts` | `'single' \| 'multiple' \| 'children'`, the kinds `PlatformAdapter.contentQuery` builds |
