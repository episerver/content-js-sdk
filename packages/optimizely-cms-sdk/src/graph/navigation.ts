import { GraphResponseError } from './error.js';
import {
  type ScalarFilter,
  pathScalarFilter,
  referenceScalarFilter,
  toLocaleEnumValues,
} from './filters.js';
import {
  type GraphClientContext,
  type GraphGetLinksOptions,
  type GraphReference,
  parseGraphReference,
  resolveQueryOptions,
} from './options.js';
import { type GetLinksResponse, getLinksQuery } from './queries.js';

/** One page in the answer to `getPath` or untyped `getItems`. */
export type LinkItem =
  GetLinksResponse['_Content']['item']['_link']['_Page']['items'][number];

/**
 * The filter and locale list behind `getPath` and `getItems`.
 *
 * A requested locale is carried only by the `locale:` field argument, never by
 * `_metadata.locale` in the `where` clause. Those two are not interchangeable:
 * a language-fallback document keeps the `_metadata.locale` of the language it
 * was authored in and announces the requested one through `fallbackForLocale`,
 * so filtering on `_metadata.locale` excludes every fallback and the lookup
 * comes back empty. The `locale:` argument is what resolves fallbacks.
 */
export function linksFilter(
  reference: string | GraphReference,
  host: string | undefined,
  options?: GraphGetLinksOptions,
): { filter: ScalarFilter; locales: string[] | undefined } {
  if (typeof reference === 'string' && !reference.startsWith('graph://')) {
    return { filter: pathScalarFilter(reference, host), locales: options?.locales };
  }

  const ref = typeof reference === 'string' ? parseGraphReference(reference) : reference;
  return {
    filter: referenceScalarFilter({ key: ref.key, version: ref.version }),
    locales: options?.locales ?? (ref.locale ? [ref.locale] : undefined),
  };
}

/** The ancestors of a page, top-most first. See `GraphClient.getPath`. */
export async function getPath(
  context: GraphClientContext,
  reference: string | GraphReference,
  options?: GraphGetLinksOptions,
): Promise<LinkItem[] | null> {
  const queryOptions = resolveQueryOptions(context, options);
  const { filter, locales } = linksFilter(reference, queryOptions.host, options);

  const variables = { ...filter.variables, locale: toLocaleEnumValues(locales) };
  const isPublishedOnly = queryOptions.publishedOnly && !filter.variables.version;
  const query = getLinksQuery('GetPath', filter.filterShape, isPublishedOnly);

  const data = (await context.request(
    query,
    variables,
    undefined,
    queryOptions.cache,
    queryOptions.slot,
    queryOptions.stored,
  )) as GetLinksResponse;

  if (!data._Content.item._id) {
    return null;
  }

  const links = data._Content.item._link._Page.items;
  const sortedKeys = data._Content.item._metadata.path;

  if (!sortedKeys) {
    throw new GraphResponseError(
      'The `_metadata` does not contain any `path` field. Ensure that the path you requested is an actual page and not a block. If the problem persists, contact Optimizely support',
      {
        request: {
          query,
          variables,
        },
      },
    );
  }

  const linkMap = new Map(links.map(link => [link._metadata?.key, link]));
  return sortedKeys.map(key => linkMap.get(key)).filter(item => item !== undefined);
}
