# Implementation Plan: getItems Sort Option

**Branch**: `feature/CMS-58287-getItems-sort` | **Date**: 2026-11-02, revised 2026-12-17 | **Spec**: [spec.md](spec.md)

## Summary

Replace the unreleased, Graph-shaped `orderBy` option of `getItems` with a `sort` option: metadata field names, `{ by, direction }` and, with a new `type` option, `{ property, direction }`. Every sort ends with `_metadata.key` and `_metadata.locale` for a stable order. Every child, up to Graph's 10,000, is fetched in pages of 100, five at a time, unless `limit` caps it. `type` queries the concrete content type inside `_link` and returns full content. The typed client passes its own type.

## Technical Context

**Language/Version**: TypeScript, Node.js >=24

**Primary Dependencies**: `@optimizely/cms-sdk` (this package)

**Testing**: Vitest with `--typecheck`. The PaaS contract snapshot pins the queries sent.

**Constraints**: Works on SaaS and PaaS through `PlatformAdapter`; no new dependencies.

## Constitution Check

No constitution defined. No gates to evaluate.

## Project Structure

```text
packages/optimizely-cms-sdk/src/
├── graph/
│   ├── itemsOptions.ts   # Sort and options types, SortableProperty
│   ├── itemsSort.ts      # Validation and orderBy serialization
│   ├── paging.ts         # resolveLimit, fetchAllPages
│   ├── items.ts          # getItems: untyped and typed selections
│   ├── navigation.ts     # getPath, linksFilter, LinkItem
│   ├── queries.ts        # GetItems query with orderBy/limit/skip/total
│   ├── createQuery.ts    # Children query, createContentQuery(kind, …)
│   ├── contentNodes.ts   # normalizeItem, shared with operations.ts
│   ├── platform.ts       # contentQuery accepts 'children'
│   ├── paas.ts           # Same
│   ├── typedClient.ts    # getItems passes type
│   └── index.ts          # GraphClient.getItems overloads
└── util/cache.ts          # 'children' query kind, orderBy in cache key
```

## Steps (one commit each)

1. Replace `orderBy` with `sort` (metadata keys, tie-breaker, validation).
2. Fetch all children (skip/limit paging, `limit` option).
3. `type` option (children query, property sorts, one `getItems` for both paths).
4. Typed client passes `type`.
5. Docs, spec and changeset.
