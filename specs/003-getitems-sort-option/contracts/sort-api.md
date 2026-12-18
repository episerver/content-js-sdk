# Contract: getItems Sort API

## Public API Surface

### Types (exported from `@optimizely/cms-sdk`)

```typescript
type OrderDirection = 'ASC' | 'DESC';

type ItemsSortField = 'sortOrder' | 'displayName' | 'published' | 'created' | 'lastModified';

type ItemsSortKey<TProperty extends string = never> =
  | ItemsSortField
  | { by: ItemsSortField; direction?: OrderDirection }
  | { property: TProperty; direction?: OrderDirection };

type ItemsSort<TProperty extends string = never> =
  | ItemsSortKey<TProperty>
  | ReadonlyArray<ItemsSortKey<TProperty>>;

/** Property names of T that are string/integer/float/boolean/dateTime and queryable or searchable. */
type SortableProperty<T extends AnyContentType> = /* … */;

type GraphGetItemsOptions = GraphGetLinksOptions & {
  sort?: ItemsSort; // default 'sortOrder'
  limit?: number; // default: all children
};

type GraphGetTypedItemsOptions<T extends AnyContentType | string> = GraphGetLinksOptions & {
  type: T;
  sort?: ItemsSort<T extends AnyContentType ? SortableProperty<T> : string>;
  limit?: number;
};
```

### Method signatures

```typescript
class GraphClient {
  getItems<T extends AnyContentType>(
    reference: string | GraphReference,
    options: GraphGetTypedItemsOptions<T>,
  ): Promise<ContentProps<T>[] | null>;
  getItems(
    reference: string | GraphReference,
    options: GraphGetTypedItemsOptions<string>,
  ): Promise<ContentProps<AnyContentType>[] | null>;
  // Last, so ReturnType<GraphClient['getItems']> is the link item array.
  getItems(
    reference: string | GraphReference,
    options?: GraphGetItemsOptions,
  ): Promise<PageLink[] | null>;
}

type TypedContentMethods<T> = {
  getItems(
    reference: string | GraphReference,
    options?: Omit<GraphGetTypedItemsOptions<T>, 'type'>,
  ): Promise<ContentProps<T>[] | null>;
  // …
};
```

## Behavior Contract

| Scenario | Input | `orderBy` sent / result |
|----------|-------|-------------------------|
| Default | `getItems('/blog')` | `{ _metadata: { sortOrder: ASC, key: ASC, locale: ASC } }` |
| Field name | `sort: 'displayName'` | `{ _metadata: { displayName: ASC, key: ASC, locale: ASC } }` |
| Field + direction | `sort: { by: 'published', direction: 'DESC' }` | `{ _metadata: { published: DESC, key: ASC, locale: ASC } }` |
| Several fields | `sort: [{ by: 'published', direction: 'DESC' }, 'displayName']` | `{ _metadata: { published: DESC, displayName: ASC, key: ASC, locale: ASC } }` |
| Property | `type: Article, sort: { property: 'title', direction: 'DESC' }` | `{ title: DESC, _metadata: { key: ASC, locale: ASC } }` |
| Property, then metadata | `[{ property: 'priority' }, { by: 'published', direction: 'DESC' }]` | `{ priority: ASC, _metadata: { published: DESC, key: ASC, locale: ASC } }` |
| Metadata, then property | `['displayName', { property: 'title' }]` | `{ _metadata: { displayName: ASC }, title: ASC }` (no tie-breaker) |
| Split metadata keys | `['displayName', { property: 'title' }, 'published']` | Throws: metadata fields must be one after another |
| Unknown field | `sort: 'foo'` | Throws: `Invalid sort field "foo". Use one of: …` |
| Bad direction | `{ by: 'published', direction: 'UP' }` | Throws: `Invalid sort direction for "published"` |
| Property without `type` | `sort: { property: 'title' }` | Throws: needs the `type` option |
| Missing property | `{ property: 'missing' }` | Throws: has no property "missing" |
| Unsortable type | `{ property: 'body' }` (richText) | Throws: names the sortable property types |
| Default indexing | `{ property: 'summary' }` | Throws: set its indexingType to 'queryable' or 'searchable' |
| Unregistered type | `type: 'Unknown'` | Throws `GraphMissingContentTypeError` |
| Bad limit | `limit: 0` | Throws: expected a positive integer |
| 150 children | none | Two requests (`skip: 0` and `skip: 100`, `limit: 100`), 150 items |
| Missing parent | none | `null` |

## GraphQL Query Contract

### Without `type`

```graphql
query GetItems($key: String, $version: String, $metadataLocale: String, $locale: [Locales], $limit: Int, $skip: Int) {
  _Content(where: …, locale: $locale) {
    item {
      _id
      _metadata { ...on InstanceMetadata { path } }
      _link(type: ITEMS) {
        _Page(locale: $locale, where: { _metadata: { status: { eq: "Published" } } }, orderBy: { _metadata: { sortOrder: ASC, key: ASC, locale: ASC } }, limit: $limit, skip: $skip) {
          total
          items { _metadata { key sortOrder displayName published locale types url { base hierarchical default } } }
        }
      }
    }
  }
}
```

The `where` on the link field appears whenever `publishedOnly` is on (the default, unless the reference names a version). The parent's status filter doesn't reach `_link`, so without it a client that can see drafts gets every version of each child.

### With `type`

A `GetContentMetadata` request runs first, to find whether the parent exists and which fragments the instance supports. Then:

```graphql
fragment ArticlePage on ArticlePage { … }
query GetChildren($key: String, $version: String, $metadataLocale: String, $locale: [Locales], $limit: Int, $skip: Int) {
  _Content(where: …, locale: $locale) {
    item {
      _id
      _link(type: ITEMS) {
        ArticlePage(locale: $locale, where: …same as above…, orderBy: …same as above…, limit: $limit, skip: $skip) {
          total
          items { __typename ...ArticlePage _metadata { variation } }
        }
      }
    }
  }
}
```
