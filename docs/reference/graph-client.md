# GraphClient

The client that fetches content from Optimizely Graph. The SDK builds each GraphQL query
from your registered content types, so the methods take a path or a key rather than a
query.

```ts
import { getClient } from '@optimizely/cms-sdk';

const client = getClient();
const content = await client.getContentByPath('/en/about/');
```

Get a client with `getClient()` after calling `config()`, or construct one with
`new GraphClient(apiKey, options)`. Both are described in
[`config()`, `getClient()` and `GraphClient`](./config.md), with every option they take.

## Options by method

Every method accepts the `query` options from [`config()`](./config.md) as its last
argument. A value passed to a method overrides the configured default for that call. Not
every method uses every option:

| Option            | `getContentByPath` | `getContent`                                 | `getPreviewContent` | `getPath`, `getItems`                  |
| ----------------- | ------------------ | -------------------------------------------- | ------------------- | -------------------------------------- |
| `cache`           | Yes                | Yes. Defaults to `false` with `previewToken` | No, always `false`  | Yes                                    |
| `stored`          | Yes                | Yes                                          | Yes                 | Yes                                    |
| `slot`            | Yes                | Yes                                          | Yes                 | Yes                                    |
| `host`            | Yes                | No                                           | No                  | Only when given a URL path             |
| `publishedOnly`   | Yes                | Not with `previewToken` or a `version`       | No, always `false`  | Not when the reference has a `version` |
| `resolveTaxonomy` | Yes                | Yes                                          | Yes                 | Only `getItems` with `type`            |

Some methods take extra options of their own: `variation` for `getContentByPath()`,
`previewToken` for `getContent()`, `forceMediaToken` for `getPreviewContent()`,
`locales` for `getPath()` and `getItems()`, and `type`, `sort` and `limit` for
`getItems()`.

The option types are exported from `@optimizely/cms-sdk`: `GraphGetContentOptions`,
`GraphGetItemOptions`, `GraphGetPreviewOptions`, `GraphGetLinksOptions`,
`GraphGetItemsOptions`, `GraphGetTypedItemsOptions` and `GraphQueryOptions`.

## getContentByPath()

Fetches the content published at a URL path.

```ts
client.getContentByPath(path: string, options?: GraphGetContentOptions): Promise<any[]>
```

### Parameters

- `path` — a URL path, such as `'/en/about/'`. It matches the content's default or
  hierarchical URL, with or without a trailing slash.
- `options` (optional):
  - `variation` — which experience variations to return:
    - `{ include: 'NONE' }` returns the original content only. Leaving `variation` out is
      the same.
    - `{ include: 'ALL' }` returns the original and every variation.
    - `{ include: 'SOME', value: ['<variation>', …], includeOriginal? }` returns the
      listed variations, plus the original if `includeOriginal` is `true`.
  - `cache`, `stored`, `slot`, `host`, `publishedOnly`, `resolveTaxonomy` — see
    [Options by method](#options-by-method).

### Returns

A promise of an array with every item at the path. The array is empty if nothing matches.

### Caveats

- **The result is an array.** Without `host`, a path that exists on several sites returns
  one item per site. With `variation`, each variation is a separate item.
- **A content type you haven't registered returns an empty array.** The SDK can only build
  a query for types passed to `initContentTypeRegistry()`.
- **`resolveTaxonomy` needs taxonomy fields.** It does nothing when `fragment.taxonomy` is
  `'off'`, or when it's `'automatic'` and the Graph schema has no categories.

### Usage

#### Fetching the page for a route

```tsx
// src/app/[...slug]/page.tsx
import { getClient } from '@optimizely/cms-sdk';
import { OptimizelyComponent } from '@optimizely/cms-sdk/react/server';
import { notFound } from 'next/navigation';

type Props = {
  params: Promise<{ slug: string[] }>;
};

export default async function Page({ params }: Props) {
  const { slug } = await params;
  const content = await getClient().getContentByPath(`/${slug.join('/')}/`);

  if (content.length === 0) notFound();

  return <OptimizelyComponent content={content[0]} />;
}
```

#### Fetching a variation

Pass the variation a visitor should see. With `includeOriginal`, a visitor still gets the
original when the page has no such variation:

```ts
import { getClient } from '@optimizely/cms-sdk';

const content = await getClient().getContentByPath('/en/pricing/', {
  variation: { include: 'SOME', value: ['business'], includeOriginal: true },
});
```

#### Fetching from a specific site

```ts
import { getClient } from '@optimizely/cms-sdk';

const content = await getClient().getContentByPath('/en/contact/', {
  host: 'https://shop.example.com',
});
```

To take the site from the incoming request, see
[Serve several sites from one CMS](../guides/multi-site.md).

## getContent()

Fetches one content item by its key.

```ts
client.getContent(reference: string | GraphReference, options?: GraphGetItemOptions): Promise<any>
```

### Parameters

- `reference` — a [`GraphReference`](#graphreference) object, or the same reference as a
  `graph://` string.
- `options` (optional):
  - `previewToken` — a preview token, to fetch a version that isn't published.
  - `cache`, `stored`, `slot`, `publishedOnly`, `resolveTaxonomy` — see
    [Options by method](#options-by-method).

### Returns

A promise of the content item, or `null` if nothing matches.

### Caveats

- **A string must be a `graph://` reference.** A URL path such as `'/en/about/'` throws.
  Use `getContentByPath()` for paths.
- **`locale` and `version` both filter.** With only `locale`, you get the published
  version in that locale. With `version`, you get that version, and if you also pass a
  `locale` that doesn't match it, you get `null`.
- **A `version` or a `previewToken` turns `publishedOnly` off for the call**, because the
  version asked for is rarely the published one.
- **`previewToken` replaces the client's credential.** Neither the single key nor `auth`
  is sent with that request, and `cache` defaults to `false` unless you pass it.
- **A content type you haven't registered returns `null`.**

### Usage

#### Fetching an item by key

```ts
import { getClient } from '@optimizely/cms-sdk';

const content = await getClient().getContent({
  key: '880777d5a2824399b07e93e3ca70668e',
  locale: 'en',
});
```

#### Fetching an item from a `graph://` string

```ts
import { getClient } from '@optimizely/cms-sdk';

const content = await getClient().getContent(
  'graph://cms/Page/880777d5a2824399b07e93e3ca70668e?loc=sv',
);
```

#### Fetching a draft version

```ts
import { getClient } from '@optimizely/cms-sdk';

export async function getDraft(previewToken: string) {
  return getClient().getContent(
    { key: '880777d5a2824399b07e93e3ca70668e', version: '123' },
    { previewToken },
  );
}
```

Pass the `preview_token` the CMS adds to the preview URL.

## getPreviewContent()

Fetches the version an editor is previewing, from the parameters the CMS adds to the
preview URL.

```ts
client.getPreviewContent(params: PreviewParams, options?: GraphGetPreviewOptions): Promise<any>
```

### Parameters

- `params` — the preview URL's query parameters:

  | Field           | Description                                 |
  | --------------- | ------------------------------------------- |
  | `preview_token` | The token that authorises the request       |
  | `key`           | The key of the content being previewed      |
  | `ver`           | The version being previewed                 |
  | `loc`           | The locale being previewed                  |
  | `ctx`           | `'edit'` in the editor, `'preview'` outside |

- `options` (optional) — `stored`, `slot`, `resolveTaxonomy`. See
  [Options by method](#options-by-method). Also:
  - `forceMediaToken` — forces the preview token into every media URL from `src()`,
    `getSrcset()` and rich-text images. Not recommended: the token changes on every save,
    so every image and video reloads each time. A preview component adds the token only to
    media that fails to load. Use this only on a preview route that runs no client code.
    Default: `false`.

### Returns

A promise of the content item. Every object in it that has a `__typename` also gets a
`__context` property, `{ edit: boolean, preview_token: string, media_token?: string }`,
which the React components use to add editing attributes and media tokens. `media_token`
is set only with `forceMediaToken`.

### Caveats

- **It always bypasses the cache and returns drafts.** `cache` and `publishedOnly` are
  forced to `false`.
- **It throws if the content doesn't exist.** The error is a `GraphResponseError` with the
  message `Content with key '<key>' could not be found. Verify it exists in the CMS.`
- **It throws for an unregistered content type**, with a `GraphMissingContentTypeError`.
- **It fills in the request context** with the preview token, key, version, locale,
  content type and mode, so that components further down can read them. In React, wrap the
  page in `withAppContext()`. See [Request context](../guides/request-context.md).

### Usage

#### Rendering a preview route

```tsx
// src/app/preview/page.tsx
import { getClient, type PreviewParams } from '@optimizely/cms-sdk';
import { OptimizelyComponent, withAppContext } from '@optimizely/cms-sdk/react/server';
import { NextPreviewComponent } from '@optimizely/cms-sdk/react/nextjs';
import Script from 'next/script';

type Props = {
  searchParams: Promise<Record<string, string>>;
};

async function Page({ searchParams }: Props) {
  const content = await getClient().getPreviewContent(
    (await searchParams) as PreviewParams,
  );

  return (
    <>
      <Script
        src={
          new URL(
            '/util/javascript/communicationinjector.js',
            process.env.OPTIMIZELY_CMS_URL,
          ).href
        }
      />
      <NextPreviewComponent />
      <OptimizelyComponent content={content} />
    </>
  );
}

export default withAppContext(Page);
```

See [Live preview](../learn/live-preview.md) for the rest of the setup.

## getPath()

Fetches the ancestors of a page, for breadcrumbs.

```ts
client.getPath(reference: string | GraphReference, options?: GraphGetLinksOptions): Promise<PageLink[] | null>
```

### Parameters

- `reference` — the page, as one of:
  - a URL path, such as `'/en/about/team/'`
  - a `graph://` string
  - a [`GraphReference`](#graphreference) object
- `options` (optional):
  - `locales` — the locales to return the pages in, such as `['en', 'sv']`. Language
    fallbacks apply. Defaults to the reference's `locale`, if it has one.
  - `cache`, `stored`, `slot`, `host`, `publishedOnly` — see
    [Options by method](#options-by-method).

### Returns

A promise of an array of pages, from the top-most ancestor down to the page itself. It is
`null` if the page doesn't exist. Each item has this shape:

```ts
type PageLink = {
  _metadata?: {
    key: string;
    sortOrder?: number;
    displayName?: string;
    locale?: string;
    types: string[];
    url?: { base?: string; hierarchical?: string; default?: string };
  };
};
```

The SDK doesn't export a `PageLink` type. The name is used here for readability.

### Caveats

- **It only works for pages.** For a component or other content without a place in the
  page tree, it throws a `GraphResponseError`.
- **A string that doesn't start with `graph://` is treated as a URL path.**
- **The first item is usually the start page.** Drop it with `slice(1)` if your
  breadcrumbs shouldn't show it.

### Usage

#### Building breadcrumbs

```tsx
// src/components/Breadcrumbs.tsx
import { getClient } from '@optimizely/cms-sdk';

export default async function Breadcrumbs({ path }: { path: string }) {
  const ancestors = (await getClient().getPath(path)) ?? [];
  const crumbs = ancestors.slice(1);

  return (
    <nav aria-label='Breadcrumb'>
      <ol>
        {crumbs.map(page => (
          <li key={page._metadata?.key}>
            <a href={page._metadata?.url?.hierarchical}>{page._metadata?.displayName}</a>
          </li>
        ))}
      </ol>
    </nav>
  );
}
```

#### Fetching ancestors by key

```ts
import { getClient } from '@optimizely/cms-sdk';

const ancestors = await getClient().getPath({
  key: '880777d5a2824399b07e93e3ca70668e',
  locale: 'sv',
});
```

## getItems()

Fetches the child pages of a page, for navigation menus and listings.

```ts
client.getItems(reference: string | GraphReference, options?: GraphGetItemsOptions): Promise<PageLink[] | null>
client.getItems(reference: string | GraphReference, options: GraphGetTypedItemsOptions<T>): Promise<ContentProps<T>[] | null>
```

### Parameters

- `reference` — the page, in any of the forms [`getPath()`](#getpath) accepts.
- `options` (optional):
  - `type` — a content type, or its key. Only children of that type come back, as full
    content instead of `PageLink`s. The type must be registered.
  - `sort` — the order of the children, as one sort key or an array of them. Defaults to
    `'sortOrder'`, the order editors set in the CMS, also for an empty array. See
    [Sort keys](#sort-keys).
  - `limit` — the most children to return. Defaults to all of them.
  - `locales` — as for [`getPath()`](#getpath).
  - `cache`, `stored`, `slot`, `host`, `publishedOnly`, and `resolveTaxonomy` with
    `type` — see [Options by method](#options-by-method).

#### Sort keys

Each sort key is one of:

- A metadata field: `'sortOrder'`, `'displayName'`, `'published'`, `'created'` or
  `'lastModified'`. It sorts ascending.
- `{ by: field, direction: 'ASC' | 'DESC' }`, for one of the same fields.
- `{ property: name, direction?: 'ASC' | 'DESC' }`, for a property of `type`. It needs the
  `type` option. The property must be a `string`, `integer`, `float`, `boolean` or
  `dateTime` with its `indexingType` set to `'queryable'` or `'searchable'`.

In an array, earlier keys come first, and the metadata fields must sit next to each other.

### Returns

A promise of an array of the page's children. It is `null` if the page doesn't exist.

- Without `type`, each child has the same `PageLink` shape as [`getPath()`](#getpath)
  returns.
- With `type`, each child is a `ContentProps<T>` of that content type, with all its
  properties.

### Caveats

- **Only pages are returned without `type`.** Child items that aren't pages are left out.
  With `type`, only children of that type are returned.
- **Children with equal sort values keep a stable order.** The SDK adds the content key and
  locale as the last sort keys, so they don't swap places between requests.
- **Put `property` keys before metadata fields when there are more than 100 children.**
  With a `property` key after the metadata fields, the SDK can't add those last sort keys.
  Children with equal values may then change places between the requests of 100, so one
  can come back twice and another not at all.
- **Children without a value for the sort field come last**, in either direction. Text such
  as `displayName` sorts without regard to case.
- **Every child is fetched**, in requests of 100 children each. Set `limit` when you only
  need the first few.
- **At most 10,000 children are returned**, the first ones in sort order. Graph can't page
  through more than that within a parent.
- **A string that doesn't start with `graph://` is treated as a URL path.**

### Usage

#### Building a navigation menu

```tsx
// src/components/MainNavigation.tsx
import { getClient } from '@optimizely/cms-sdk';

export default async function MainNavigation() {
  const children = (await getClient().getItems('/en/')) ?? [];

  return (
    <nav aria-label='Main'>
      <ul>
        {children.map(page => (
          <li key={page._metadata?.key}>
            <a href={page._metadata?.url?.hierarchical}>{page._metadata?.displayName}</a>
          </li>
        ))}
      </ul>
    </nav>
  );
}
```

The children come back in the order editors set in the CMS.

#### Sorting by display name

```ts
import { getClient } from '@optimizely/cms-sdk';

const children = await getClient().getItems('/en/', { sort: 'displayName' });
```

#### Sorting newest first

```ts
import { getClient } from '@optimizely/cms-sdk';

const children = await getClient().getItems('/en/', {
  sort: { by: 'published', direction: 'DESC' },
});
```

#### Sorting by several fields

```ts
import { getClient } from '@optimizely/cms-sdk';

const children = await getClient().getItems('/en/', {
  sort: [{ by: 'published', direction: 'DESC' }, 'displayName'],
});
```

#### Listing the latest articles under a page

```tsx
// src/components/LatestArticles.tsx
import { getClient } from '@optimizely/cms-sdk';
import { ArticleContentType } from '@/content-types/Article';

export default async function LatestArticles() {
  const articles =
    (await getClient().getItems('/en/news/', {
      type: ArticleContentType,
      sort: { property: 'publishDate', direction: 'DESC' },
      limit: 5,
    })) ?? [];

  return (
    <ul>
      {articles.map(article => (
        <li key={article._metadata.key}>{article.title}</li>
      ))}
    </ul>
  );
}
```

Each article has the properties of `ArticleContentType`. For the `publishDate` sort to
work, the property is declared with `indexingType: 'queryable'`.

#### Fetching children in several locales

```ts
import { getClient } from '@optimizely/cms-sdk';

const children = await getClient().getItems('/en/', { locales: ['en', 'sv'] });
```

## request()

Sends a GraphQL query you write yourself, for anything the other methods don't cover.

```ts
client.request(query: string, variables: any, previewToken?: string, cache?: boolean, slot?: GraphSlot, stored?: boolean): Promise<any>
```

### Parameters

- `query` — the GraphQL query.
- `variables` — the query's variables. Pass `{}` if it has none.
- `previewToken` (optional) — a preview token, sent instead of the client's credential.
- `cache` (optional) — whether Graph may serve a cached response. Defaults to `true`.
- `slot` (optional) — `'Current'` or `'New'`. Defaults to `'Current'`.
- `stored` (optional) — whether to send the query as a stored query. Defaults to `false`.

### Returns

A promise of the response's `data` field.

### Caveats

- **It ignores the client's `query` defaults.** `cache` defaults to `true` even when
  `auth` is set. Pass `false` explicitly for a request whose response depends on who asks.
- **It throws when Graph returns errors and no data.** If Graph returns errors alongside
  partial data, the SDK logs a warning and returns the data.
- **Errors are exported as `GraphErrors`**, such as `GraphErrors.GraphResponseError`, so
  you can check them with `instanceof`.

### Usage

#### Listing pages for static generation

```ts
import { getClient } from '@optimizely/cms-sdk';

const data = await getClient().request(
  `query GetPages {
    _Page(limit: 100) {
      items {
        _metadata {
          url {
            default
          }
        }
      }
    }
  }`,
  {},
);
```

## Typed client

A typed client wraps `GraphClient` with one namespace per content type. Each namespace
provides shorter method names (`getByPath`, `get`, `getItems`, `getPath`) and return types
inferred from the content type definition. `getItems` and `getPath` only return items of
the namespace's type, and `getItems` autocompletes the properties you can sort by.

### createTypedClient()

Creates a typed client from an explicit content-type map.

```ts
import { getClient, createTypedClient } from '@optimizely/cms-sdk';
import { NewsPage, StandardPage } from './content-types';

const client = createTypedClient(getClient(), {
  news: NewsPage,
  standard: StandardPage,
});
```

Each key in the map becomes a namespace:

```ts
// Return type is ContentProps<typeof NewsPage>[]
const items = await client.news.getItems('/blog', {
  sort: { property: 'publishDate', direction: 'DESC' },
  //                ^ only NewsPage properties Graph can sort by
});

// Return type is ContentProps<typeof StandardPage> | null
const page = await client.standard.get({ key: 'abc123' });

// For untyped operations, use getClient() directly
const preview = await getClient().getPreviewContent(params);
```

The typed client is designed for code generation. Run
[`generate client`](./cli.md#generate-client) to create the map automatically from your
content types:

```sh
optimizely-cms-cli generate client
```

### createTypedClientFromRegistry()

Creates a client from the content types already in the registry. Useful for runtime use
when you don't need compile-time type narrowing.

```ts
import { getClient, createTypedClientFromRegistry } from '@optimizely/cms-sdk';

// All registered content types
const client = createTypedClientFromRegistry(getClient());

// Only page types
const pages = createTypedClientFromRegistry(getClient(), '_page');
```

Keys are the content type's `key` field, lowercased. Because the registry is populated at
runtime, the return types are not narrowed — use `createTypedClient()` or the generated client
for full type safety.

### Namespace methods

Each namespace on a typed client has these methods:

| Method             | Signature                                                                                      | Returns                          |
| ------------------ | ---------------------------------------------------------------------------------------------- | -------------------------------- |
| `getByPath` | `(path: string, options?: GraphGetContentOptions) => Promise<ContentProps<CT>[]>`               | Content at a URL path            |
| `get`       | `(reference: string \| GraphReference, options?: GraphGetItemOptions) => Promise<ContentProps<CT> \| null>` | One content item by key |
| `getItems`         | `(reference: string \| GraphReference, options?: Omit<GraphGetTypedItemsOptions<CT>, 'type'>) => Promise<ContentProps<CT>[] \| null>` | Child pages of this type |
| `getPath`          | `(reference: string \| GraphReference, options?: GraphGetLinksOptions) => Promise<ContentProps<CT>[] \| null>` | Ancestors of this type   |

`getItems` is [`GraphClient.getItems()`](#getitems) with `type` set to the namespace's
content type, so its `sort` accepts that type's sortable properties.

### Untyped operations

The typed client wraps `getByPath`, `get`, `getItems` and `getPath`.
For other operations (such as `request()` or `getPreviewContent()`), use `getClient()`
directly:

```ts
import { getClient } from '@optimizely/cms-sdk';

const preview = await getClient().getPreviewContent(params);
```

## GraphReference

A reference to one content item, accepted by `getContent()`, `getPath()` and `getItems()`.

```ts
import type { GraphReference } from '@optimizely/cms-sdk';

const reference: GraphReference = {
  key: '880777d5a2824399b07e93e3ca70668e',
  locale: 'en',
};
```

| Field     | Type     | Required | Description                                    |
| --------- | -------- | -------- | ---------------------------------------------- |
| `key`     | `string` | Yes      | The content key                                |
| `locale`  | `string` | No       | The locale, such as `'en'` or `'sv'`           |
| `version` | `string` | No       | A specific version                             |
| `type`    | `string` | No       | The content type key. Not used in the query    |
| `source`  | `string` | No       | Reserved for future use. Not used in the query |

### The `graph://` string format

The same reference can be written as a string:

```text
graph://[<source>/][<type>/]<key>[?loc=<locale>&ver=<version>]
```

The path has one, two or three segments, read like this:

| String                                        | Parsed as                                            |
| --------------------------------------------- | ---------------------------------------------------- |
| `graph://<key>`                               | `{ key }`                                            |
| `graph://<type>/<key>`                        | `{ type, key }`                                      |
| `graph://<source>/<type>/<key>`               | `{ source, type, key }`                              |
| `graph://<source>/<type>/<key>?loc=en&ver=12` | `{ source, type, key, locale: 'en', version: '12' }` |

So `graph://Page/880777d5a2824399b07e93e3ca70668e` and
`graph://cms/Page/880777d5a2824399b07e93e3ca70668e` are both valid and fetch the same
item, since only `key`, `loc` and `ver` affect the query.

### Caveats

- **A string must start with `graph://`.** Otherwise `getContent()` throws
  `Invalid graph reference format. Expected to start with "graph://"`, while `getPath()`
  and `getItems()` treat it as a URL path.
- **A string with no key throws**
  `Invalid graph reference format. Expected at least key to be present`.
- **Don't use more than three segments.** With four or more, the first segment is read as
  the key.
- Query parameters other than `loc` and `ver` are ignored, and so are trailing slashes.

## Troubleshooting

### `getContentByPath()` returns an empty array

- Check that the content is published, and that the path matches its URL in the CMS,
  including the locale prefix.
- Check that its content type is registered with `initContentTypeRegistry()`.
- If you set `host`, check that it matches the site's URL base, including the scheme.

### `Unknown type` or `Cannot query field` errors

The content types in your code and in the CMS are out of sync. Push them with
`optimizely-cms-cli config push`. See [CLI](./cli.md).

### `getPath()` throws that `_metadata` has no `path` field

The full message starts with ``The `_metadata` does not contain any `path` field``.
`getPath()` was called for content that isn't a page. Pass the path or key of a page.

### `getItems()` throws that a property can't be sorted by

Graph only sorts by properties it indexes for filtering. Set the property's `indexingType`
to `'queryable'` or `'searchable'`, then push your content types with
`optimizely-cms-cli config push`.
