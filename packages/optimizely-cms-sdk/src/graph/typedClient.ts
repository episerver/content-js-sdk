import type { GraphClient } from './index.js';
import type { ContentProps } from '../infer.js';
import type { AnyContentType } from '../model/contentTypes.js';
import type {
  AnyProperty,
  ContentProperty,
  ContentReferenceProperty,
  FloatProperty,
  IntegerProperty,
  LinkProperty,
  RichTextProperty,
  UrlProperty,
} from '../model/properties.js';
import type {
  GraphGetContentOptions,
  GraphGetItemOptions,
  GraphGetItemsOptions,
  GraphGetLinksOptions,
  GraphReference,
  OrderBy,
  OrderDirection,
} from './options.js';
import { getAllContentTypes } from '../model/contentTypeRegistry.js';

// PUBLIC TYPES

/** A mapping of user-friendly keys to content type definitions. */
export type ContentTypeMap = Record<string, AnyContentType>;

// Property types missing here (string, boolean, dateTime…) have no orderBy input in Graph.
type PropertyOrderByInput<TProperty extends AnyProperty> =
  TProperty extends RichTextProperty ? { html?: OrderDirection }
  : TProperty extends LinkProperty ?
    {
      text?: OrderDirection;
      title?: OrderDirection;
      target?: OrderDirection;
      url?: Record<string, OrderDirection>;
    }
  : TProperty extends ContentProperty | ContentReferenceProperty | UrlProperty ?
    Record<string, OrderDirection>
  : TProperty extends IntegerProperty | FloatProperty ? OrderDirection
  : never;

type PropertiesOf<TContentType> =
  TContentType extends { properties: infer P extends Record<string, AnyProperty> } ? P
  : {};

type PropertyOrderBy<TProperties extends Record<string, AnyProperty>> = {
  [K in keyof TProperties as PropertyOrderByInput<TProperties[K]> extends never ? never
  : K]?: PropertyOrderByInput<TProperties[K]>;
};

/**
 * Typed `orderBy` clause for a specific content type, matching Graph schema.
 *
 * ```ts
 * { body: { html: 'ASC' }, _metadata: { published: 'DESC' } }
 * ```
 */
export type TypedOrderBy<TContentType extends AnyContentType> = PropertyOrderBy<
  PropertiesOf<TContentType>
> &
  Pick<OrderBy, '_metadata' | '_itemMetadata' | '_changesetMetadata' | '_modified'>;

type TypedGetItemsOptions<TContentType extends AnyContentType> = Omit<
  GraphGetItemsOptions,
  'orderBy'
> & {
  orderBy?: TypedOrderBy<TContentType>;
};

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

  getItems(
    reference: string | GraphReference,
    options?: TypedGetItemsOptions<TContentType>,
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

function buildNamespace<TContentType extends AnyContentType>(
  client: GraphClient,
  contentType: TContentType,
): TypedContentMethods<TContentType> {
  type Items = Array<ContentProps<TContentType>> | null;

  const { key } = contentType;

  const methods: TypedContentMethods<TContentType> = {
    getByPath: (path, options) => client.getContentByPath(path, options),
    get: (reference, options) => client.getContent(reference, options),
    getItems: async (reference, options) =>
      filterByType(await client.getItems(reference, options), key) as Items,
    getPath: async (reference, options) =>
      filterByType(await client.getPath(reference, options), key) as Items,
  };

  return methods;
}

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
 * // Fully typed — return type is ContentProps<typeof NewsPageCT>[]
 * const items = await typed.news.getItems('/blog', {
 *   orderBy: { _metadata: { published: 'DESC' } },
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
