import { GraphResponseError, OptimizelyGraphError } from './error.js';
import {
  type ScalarFilter,
  pathScalarFilter,
  referenceScalarFilter,
  toLocaleEnumValues,
} from './filters.js';
import {
  type GraphClientContext,
  type GraphGetItemsOptions,
  type GraphGetLinksOptions,
  type GraphReference,
  parseGraphReference,
  resolveQueryOptions,
} from './options.js';
import { type GetLinksResponse, getItemsQuery, getLinksQuery } from './queries.js';

/** One page in the answer to `getPath` or `getItems`. */
type LinkItem = GetLinksResponse['_Content']['item']['_link']['_Page']['items'][number];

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
function linksFilter(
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

const ORDER_DIRECTIONS = new Set(['ASC', 'DESC']);
const GRAPHQL_NAME = /^[_A-Za-z][_0-9A-Za-z]*$/;

// Inlined into the query text, so every key and value must be checked to prevent injection.
function serializeOrderByEntry([key, value]: [string, unknown]): string {
  if (!GRAPHQL_NAME.test(key)) {
    throw new OptimizelyGraphError(`Invalid orderBy field "${key}"`);
  }
  if (typeof value === 'object') return `${key}: ${serializeOrderBy(value as object)}`;
  if (typeof value !== 'string' || !ORDER_DIRECTIONS.has(value)) {
    throw new OptimizelyGraphError(
      `Invalid orderBy direction for "${key}": expected 'ASC' or 'DESC'`,
    );
  }

  return `${key}: ${value}`;
}

function serializeOrderBy(orderBy: object): string {
  const parts = Object.entries(orderBy)
    .filter(([, value]) => value != null)
    .map(serializeOrderByEntry);

  return `{ ${parts.join(', ')} }`;
}

/** The children of a page. See `GraphClient.getItems`. */
export async function getItems(
  context: GraphClientContext,
  reference: string | GraphReference,
  options?: GraphGetItemsOptions,
): Promise<LinkItem[] | null> {
  const orderBy = options?.orderBy;

  const queryOptions = resolveQueryOptions(context, options);
  const { filter, locales } = linksFilter(reference, queryOptions.host, options);

  const variables = { ...filter.variables, locale: toLocaleEnumValues(locales) };
  const isPublishedOnly = queryOptions.publishedOnly && !filter.variables.version;
  const orderByClause = orderBy && serializeOrderBy(orderBy);
  const query = getItemsQuery('GetItems', filter.filterShape, {
    publishedOnly: isPublishedOnly,
    orderByClause,
  });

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

  const items = data?._Content?.item._link._Page.items;
  // Only `_metadata` is selected on each item, so only its fields can be checked for nulls.
  const sortField = Object.keys(orderBy?._metadata ?? {})[0];
  if (!items || !sortField) return items;

  const hasValue = (item: LinkItem): boolean =>
    (item._metadata as Record<string, unknown> | undefined)?.[sortField] != null;

  return [...items.filter(hasValue), ...items.filter(it => !hasValue(it))];
}
