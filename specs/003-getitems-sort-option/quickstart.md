# Quickstart Validation: getItems Sort Option

## Prerequisites

- Node.js >=24 and pnpm
- An Optimizely CMS instance with Graph access, such as the one behind `templates/nextjs-template`
- A parent page with several children that differ in sort order, display name and published date
- A content type for some of those children with a `dateTime` property declared with `indexingType: 'queryable'`, pushed with `optimizely-cms-cli config push`

## Run the tests

```sh
cd packages/optimizely-cms-sdk
pnpm test
```

## Validation scenarios

### 1. Default order

```ts
const items = await getClient().getItems('/parent');
```

**Verify**: The order matches the page tree in the CMS.

### 2. Metadata sorts

```ts
await getClient().getItems('/parent', { sort: 'displayName' });
await getClient().getItems('/parent', { sort: { by: 'published', direction: 'DESC' } });
await getClient().getItems('/parent', {
  sort: [{ by: 'published', direction: 'DESC' }, 'displayName'],
});
```

**Verify**: Alphabetical, newest first, and newest first with ties by name.

### 3. Children of one type, sorted by a property

```ts
const articles = await getClient().getItems('/parent', {
  type: ArticleContentType,
  sort: { property: 'publishDate', direction: 'DESC' },
  limit: 5,
});
```

**Verify**: Only articles, with all their properties, newest `publishDate` first, at most five.

### 4. Typed client

```ts
const articles = await getTypedClient().article.getItems('/parent', {
  sort: { property: 'publishDate', direction: 'DESC' },
});
```

**Verify**: Same result as scenario 3 without `limit`. A non-queryable property doesn't type-check.

### 5. Errors before any request

- `sort: { property: 'summary' }` on a default-indexed property throws, naming `indexingType`.
- `sort: { property: 'publishDate' }` without `type` throws.

### 6. Still to verify on a live instance

- Where Graph puts children with a `null` value for the sort field, in each direction.
- That keys in an array take priority in the order given.
- More than 100 children come back complete and without duplicates.
