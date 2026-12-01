# Serve several sites from one CMS

One Optimizely CMS instance can hold several sites, each set up as an application. The
same path, such as `/en/contact/`, can then exist on more than one of them. The `host`
option tells Graph which site a lookup by path is for.

> **You will learn**
>
> - When you need `host`
> - How to set it for a deployment that serves one site
> - How to resolve it from the incoming request
> - How to trust a proxy's headers
> - How to run several sites locally
> - What `host` doesn't affect

## When you need `host`

Each application in the CMS has a **URL base**: the scheme, host and optional port of its
primary host, such as `https://www.example.com`. Without `host`, `getContentByPath()`
returns one item for every site that has the path. With `host` set to a URL base, it only
returns content from that site.

The SDK lowercases the value, adds `https://` to a bare host and drops any path or
trailing slash. The scheme and port must still match: `http://www.example.com` misses
`https://www.example.com`, and the lookup returns an empty array. The SDK then logs one
warning per host, `No content found at "<path>" for host "<host>"`. See
[Every page is empty after setting `host`](../reference/troubleshooting.md#every-page-is-empty-after-setting-host).

## Set the host for a deployment

When each deployment serves a single site, put the URL base in an environment variable:

```ini
APPLICATION_HOST=https://www.example.com
```

Then pass it to `config()`:

```ts
// src/lib/optimizely.ts
import { config } from '@optimizely/cms-sdk';

config({
  apiKey: process.env.OPTIMIZELY_GRAPH_SINGLE_KEY!,
  query: { host: process.env.APPLICATION_HOST },
});
```

This is also the way to go for pages rendered at build time, such as those from
`generateStaticParams()` in Next.js or prerendered Astro pages. There is no request at
build time to read the host from.

## Resolve the host from the request

When one deployment answers on several domains, read the URL base from each request with
`getHost()` and pass it to `getClient()`. In the Next.js App Router, pass it the result of
`headers()`:

```tsx
// src/app/[...slug]/page.tsx
import { getClient, getHost } from '@optimizely/cms-sdk';
import { OptimizelyComponent } from '@optimizely/cms-sdk/react/server';
import { headers } from 'next/headers';
import { notFound } from 'next/navigation';

type Props = {
  params: Promise<{ slug: string[] }>;
};

export default async function Page({ params }: Props) {
  const { slug } = await params;
  const host = getHost(await headers());

  const [content] = await getClient({ query: { host } }).getContentByPath(
    `/${slug.join('/')}/`,
  );

  if (!content) notFound();

  return <OptimizelyComponent content={content} />;
}
```

Calling `headers()` makes Next.js render the route on every request, so the page is no
longer static.

`getHost()` also takes a Web `Request`. In an Astro page rendered on demand, pass
`Astro.request`:

```astro
---
// src/pages/[...slug].astro
import { getClient, getHost } from '@optimizely/cms-sdk';

const host = getHost(Astro.request);
const [content] = await getClient({ query: { host } }).getContentByPath(
  `/${Astro.params.slug}/`,
);
---
```

The same goes for any handler that receives a `Request`, such as a Next.js route handler.

`getHost()` reads the `Host` header. It takes the scheme from the request URL when given a
`Request`, and otherwise uses `https`. Pass `protocol` to choose the scheme yourself:

```ts
import { getHost } from '@optimizely/cms-sdk';
import { headers } from 'next/headers';

const host = getHost(await headers(), { protocol: 'http' });
```

When the request has no `Host` header, `getHost()` returns `undefined`. Passing that to
`getClient()` clears the `host` set in `config()`, so lookups return every site's content.
Fall back to a fixed URL base to avoid that:

```ts
import { getClient, getHost } from '@optimizely/cms-sdk';
import { headers } from 'next/headers';

const host = getHost(await headers()) ?? process.env.APPLICATION_HOST;
const client = getClient({ query: { host } });
```

## Trust a proxy's headers

Behind a CDN, load balancer or reverse proxy, the `Host` header often holds an internal
name such as `app:3000`, and the request URL says `http` even though visitors use `https`.
Proxies pass on the public values in the `Forwarded` or `X-Forwarded-*` headers. Turn on
`trustProxy` to read them:

```ts
import { getHost } from '@optimizely/cms-sdk';
import { headers } from 'next/headers';

const host = getHost(await headers(), { trustProxy: true });
```

With `trustProxy`, `getHost()` looks for each part of the URL base in this order:

1. `Forwarded` (`host=` and `proto=`)
2. `X-Forwarded-Host`, `X-Forwarded-Proto` and `X-Forwarded-Port`
3. `Host`, then the request URL, the `protocol` option or `https`

When several proxies are chained, each header holds a comma-separated list, and
`getHost()` uses the first entry: the one closest to the visitor. Default ports (`80` for
`http`, `443` for `https`) are left out of the result. Other ports are kept.

> [!WARNING]
>
> Anyone can send `X-Forwarded-Host: shop.example.com` and so fetch another site's
> content. That is why `trustProxy` is off by default. Turn it on only when every request
> passes through a proxy that overwrites these headers. A proxy that appends to them
> leaves the visitor's value first, and `getHost()` uses it.

## Run several sites locally

The URL base comes from the application's host in the CMS: its `preferredUrlScheme` and
`authority`. Give each local site its own port:

```js
// optimizely.config.mjs
export default buildConfig({
  // …
  applications: [
    {
      key: 'shop',
      // …
      hosts: [
        { authority: 'localhost:3001', type: 'primary', preferredUrlScheme: 'https' },
      ],
    },
    {
      key: 'blog',
      // …
      hosts: [
        { authority: 'localhost:3002', type: 'primary', preferredUrlScheme: 'https' },
      ],
    },
  ],
});
```

Then start the app on both ports, for example with `next dev -p 3001` and
`next dev -p 3002`. `getHost()` keeps the port, so each one returns its own site.

A local dev server serves `http`. With headers, `getHost()` still returns `https`, which
matches the configuration above. With a `Request`, it takes `http` from the request URL,
so pass `protocol: 'https'`. If you register local hosts with
`preferredUrlScheme: 'http'`, pass `protocol: 'http'` instead.

## What `host` doesn't affect

- **Lookups by key.** `getContent()`, and `getPath()` or `getItems()` given a reference,
  ignore `host`, because a key already identifies one item across all sites. Given a URL
  path, `getPath()` and `getItems()` do use it.
- **Live preview.** `getPreviewContent()` fetches the exact version named in the preview
  token, by key. The preview URL can be on any host, and you don't need `getHost()` on the
  preview route.

<details>
<summary><b>Deep dive:</b> Why doesn't the SDK set <code>host</code> for you?</summary>

The SDK never sees the request. In Next.js it could call `headers()` itself, but then
every page that fetches content would render on each request, turning off static
generation and incremental static regeneration for every app, including single-site ones.
Pages rendered at build time have no request at all. And a request's host doesn't always
match the URL base registered in the CMS, so filtering on it by default could make
existing sites return nothing.

Calling `getHost()` where the request is in scope keeps that choice with you.

</details>

## Recap

- `host` limits lookups by path to one site. Its scheme and port must match the site's URL
  base.
- For one site per deployment, set `query.host` in `config()` from an environment
  variable.
- For several domains on one deployment, pass `getHost()` the request or its headers.
- Turn on `trustProxy` only when a proxy you control sets the forwarded headers.
- Lookups by key and live preview ignore `host`.

## Related

- [`config()` options](../reference/config.md#query)
- [`getContentByPath()`](../reference/graph-client.md)
- [`optimizely.config.mjs` applications](../reference/optimizely-config.md#applications)
- [I get content from the wrong site](../reference/troubleshooting.md#i-get-content-from-the-wrong-site)
