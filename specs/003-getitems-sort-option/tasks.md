# Tasks: getItems Sort Option

**Input**: [spec.md](spec.md), [plan.md](plan.md), [research.md](research.md), [data-model.md](data-model.md), [contracts/sort-api.md](contracts/sort-api.md)

**Tests**: Included. Each step adds unit and type tests, and the PaaS contract snapshot pins the queries.

Paths are relative to `packages/optimizely-cms-sdk/src/`. The first version of these tasks (a `{ field, direction }` sort with client-side nulls-last) was superseded by this revision.

## Step 1: Replace `orderBy` with `sort`

- [x] T001 Remove `OrderBy`, `*OrderByInput`, `OrderByValue`, `TypedOrderBy` and `PropertyOrderBy*` from `graph/options.ts`, `graph/typedClient.ts` and the exports
- [x] T002 Add `toOrderByClause` in `graph/itemsSort.ts`: validate metadata fields and directions, group them under one `_metadata`, append `key: ASC, locale: ASC`
- [x] T003 Make `getItemsQuery` in `graph/queries.ts` always send `orderBy`, defaulting to `sortOrder`
- [x] T004 Remove the client-side nulls-last regroup from `graph/navigation.ts`
- [x] T005 Tests: default, each field, directions, arrays, deduplication, invalid fields and directions (`graph/__test__/graphReference.test.ts`)

## Step 2: Fetch all children

- [x] T006 Add `$limit`/`$skip` and `total` to the `GetItems` query
- [x] T007 Add `resolveLimit` and `fetchAllPages` in `graph/paging.ts`: first page, then the rest in parallel
- [x] T008 Add the `limit` option
- [x] T009 Tests: one page, several pages, `limit` under and over 100, invalid `limit`, missing parent

## Step 3: `type` option

- [x] T010 Move the items types to `graph/itemsOptions.ts`; add `ItemsSortKey` `{ property }`, `SortableProperty<T>` and `GraphGetTypedItemsOptions<T>`
- [x] T011 Add the children query in `graph/createQuery.ts` as the `'children'` kind of `createContentQuery`, cached with the `orderBy` in the key (`util/cache.ts`)
- [x] T012 Accept `'children'` in `PlatformAdapter.contentQuery` (`graph/platform.ts`, `graph/paas.ts`)
- [x] T013 Validate property sort keys in `graph/itemsSort.ts`: needs `type`, must exist, sortable type, `queryable`/`searchable`, metadata keys contiguous
- [x] T014 One `getItems` in `graph/items.ts` with an untyped and a typed `ItemsSelection`; `getPath` stays in `graph/navigation.ts`
- [x] T015 `GraphClient.getItems` overloads, with the untyped one last so `ReturnType` gives link items
- [x] T016 Tests: `graph/__test__/items.test.ts`, PaaS contract test for typed `getItems`

## Step 4: Typed client

- [x] T017 `typedClient.ts`: `getItems` passes `type`, options are `Omit<GraphGetTypedItemsOptions<T>, 'type'>`, no post-filtering (`getPath` keeps it)
- [x] T018 Tests: query sent, sortable property accepted, non-queryable property rejected

## Step 5: Docs

- [x] T019 `docs/reference/graph-client.md`: `getItems()` parameters, sort keys, returns, caveats, usage, typed client, troubleshooting
- [x] T020 `docs/guides/navigation.md`, `docs/reference/cli.md`
- [x] T021 This spec
- [ ] T022 Changeset

## Remaining

- [x] T023 Manual tests on a live instance ([quickstart.md](quickstart.md), scenario 6)
