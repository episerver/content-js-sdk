import type { GraphClient } from './index.js';
import type { ContentProps } from '../infer.js';
import type { AnyContentType } from '../model/contentTypes.js';
import type { GraphGetTypedItemsOptions } from './itemsOptions.js';
import type {
  GraphGetContentOptions,
  GraphGetItemOptions,
  GraphGetLinksOptions,
  GraphReference,
} from './options.js';
import { getAllContentTypes } from '../model/contentTypeRegistry.js';

// PUBLIC TYPES

/** A mapping of user-friendly keys to content type definitions. */
export type ContentTypeMap = Record<string, AnyContentType>;

/** Methods available on each content-type namespace of a typed client. */
export type TypedContentMethods<TContentType extends AnyContentType> = {
  getByPath(
    path: string,
    options?: GraphGetContentOptions,
  ): Promise<Array<ContentProps<TContentType>>>;

  get(
    reference: string | GraphReference,
    options?: GraphGetItemOptions,
  ): Promise<ContentProps<TContentType> | null>;

  /** The page's children of this content type, as full content. */
  getItems(
    reference: string | GraphReference,
    options?: Omit<GraphGetTypedItemsOptions<TContentType>, 'type'>,
  ): Promise<Array<ContentProps<TContentType>> | null>;

  getPath(
    reference: string | GraphReference,
    options?: GraphGetLinksOptions,
  ): Promise<Array<ContentProps<TContentType>> | null>;
};

/**
 * A typed client: one namespace per registered content type, each with
 * strongly-typed return values. For operations not covered by the typed API
 * (such as `request()` or `getPreviewContent()`), use `getClient()` directly.
 */
export type TypedClient<TMap extends ContentTypeMap> = {
  [K in keyof TMap]: TypedContentMethods<TMap[K]>;
};

// BUILDERS

const filterByType = <T extends { _metadata?: { types?: string[] } }>(
  items: T[] | null,
  contentTypeKey: string,
): T[] | null =>
  items?.filter(it => it._metadata?.types?.includes(contentTypeKey)) ?? null;

const buildNamespace = <TContentType extends AnyContentType>(
  client: GraphClient,
  contentType: TContentType,
): TypedContentMethods<TContentType> => ({
  getByPath: (path, options) => client.getContentByPath(path, options),
  get: (reference, options) => client.getContent(reference, options),
  getItems: (reference, options) =>
    client.getItems(reference, { ...options, type: contentType }),
  // getPath returns link items, which the namespace types as its content type.
  getPath: async (reference, options) => {
    const items = filterByType(await client.getPath(reference, options), contentType.key);
    return items as Array<ContentProps<TContentType>> | null;
  },
});

// CLIENT FACTORIES

/**
 * Creates a typed client from an explicit content-type map.
 *
 * Every key in `types` becomes a namespace on the returned object, with methods
 * whose return types are inferred from the content type definition.
 *
 * @example
 * ```ts
 * import { getClient, createTypedClient } from '@optimizely/cms-sdk';
 * import { NewsPageCT, ArticlePageCT } from './content-types';
 *
 * const typed = createTypedClient(getClient(), {
 *   news: NewsPageCT,
 *   article: ArticlePageCT,
 * });
 *
 * // The news pages under /blog, newest first, typed as ContentProps<typeof NewsPageCT>[]
 * const items = await typed.news.getItems('/blog', {
 *   sort: { by: 'published', direction: 'DESC' },
 * });
 *
 * // For untyped operations, use getClient() directly
 * const preview = await getClient().getPreviewContent(params);
 * ```
 *
 * Use `optimizely-cms-cli generate client` to generate the type map
 * automatically from your content type files.
 */
export const createTypedClient = <TMap extends ContentTypeMap>(
  client: GraphClient,
  types: TMap,
): TypedClient<TMap> =>
  Object.fromEntries(
    Object.entries(types).map(([key, contentType]) => [
      key,
      buildNamespace(client, contentType),
    ]),
  ) as TypedClient<TMap>;

/**
 * Creates a client with namespaces for every content type currently in the
 * registry. Because the registry is populated at runtime, the returned object
 * is `Record<string, TypedContentMethods<AnyContentType>>` — no compile-time
 * narrowing. Use {@link createTypedClient} (or a generated map) when you need full
 * type safety.
 *
 * Keys are derived from the content type `key` field, lowercased.
 *
 * @param client - A configured `GraphClient` instance
 * @param filter - Optional base-type filter (e.g. `'_page'`). When omitted,
 *   all registered content types are included.
 */
export function createTypedClientFromRegistry(
  client: GraphClient,
  filter?: AnyContentType['baseType'],
): TypedClient<ContentTypeMap> {
  const contentTypes = getAllContentTypes().filter(
    (entry): entry is AnyContentType =>
      'baseType' in entry && (!filter || entry.baseType === filter),
  );

  return createTypedClient(
    client,
    Object.fromEntries(contentTypes.map(it => [it.key.toLowerCase(), it])),
  );
}
