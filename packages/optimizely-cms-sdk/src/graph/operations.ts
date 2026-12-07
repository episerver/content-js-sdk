import { ItemsResponse } from './createQuery.js';
import {
  GraphResponseError,
  GraphMissingContentTypeError,
  OptimizelyGraphError,
} from './error.js';
import {
  type ScalarFilter,
  type GraphVariationInput,
  pathScalarFilter,
  previewScalarFilter,
  referenceScalarFilter,
  getVariationMode,
  getVariationVariables,
  toLocaleEnumValues,
} from './filters.js';
import { setContext } from '../context/config.js';
import {
  getAllContentTypes,
  getContentType,
  isContentTypeRegistered,
} from '../model/contentTypeRegistry.js';
import { isFormContentType } from '../model/formContentTypes.js';
import { contentTypeCanHoldForms } from '../util/queryUtils.js';
import { stripSourcePrefix } from '../util/baseTypeUtil.js';
import { SemanticAttributes, logWarning } from '../telemetry/index.js';
import {
  withGetContentByPathSpan,
  withGetPreviewContentSpan,
  withGetContentSpan,
} from '../telemetry/spans.js';
import {
  type DamMode,
  type GraphClientContext,
  type GraphGetContentOptions,
  type GraphGetItemOptions,
  type GraphGetItemsOptions,
  type GraphGetLinksOptions,
  type GraphGetPreviewOptions,
  type GraphQueryOptions,
  type GraphReference,
  type GraphSlot,
  type PreviewParams,
  type TaxonomyMode,
  type TaxonomyTerm,
  type ResolvedQueryOptions,
  fragmentContext,
  parseGraphReference,
  resolveQueryOptions,
} from './options.js';
import {
  type GetLinksResponse,
  FORM_CONTAINER_TYPE,
  GET_SECTION_TYPES_QUERY,
  decorateWithContext,
  findUnresolvedForms,
  getItemsQuery,
  getLinksQuery,
  hasOwnSectionTypes,
} from './queries.js';

// SECTION TYPES

/**
 * One schema lookup per endpoint for the lifetime of the process.
 *
 * The answer is a property of the schema, not of the content being fetched, so
 * it cannot vary by page, preview token or slot. Held at module scope rather
 * than on the client because `getClient()` returns a new client per call, and
 * the in-flight promise is shared so concurrent first requests make one lookup.
 */
/** How long a content fetch waits for the shared lookup before assuming the default. */
const SECTION_TYPES_WAIT_MS = 3000;

const sectionTypesByEndpoint = new Map<
  string,
  Promise<ReadonlySet<string> | undefined>
>();

/**
 * Which content types Graph gives a `composition` field.
 *
 * Costs one request the first time this process talks to an endpoint, and
 * nothing afterwards. Runs alongside the metadata request rather than before
 * it, so even that first call adds no latency.
 *
 * A failed lookup resolves to `undefined` and is not cached, so rendering
 * falls back to assuming only the forms container has the field and a later
 * request can try again.
 */
function getSectionTypes(
  context: GraphClientContext,
): Promise<ReadonlySet<string> | undefined> {
  // Nothing to learn unless the application has a type whose answer could
  // differ from the default. Forms are covered by the fallback, so an app
  // with no sections of its own never pays for this.
  if (!hasOwnSectionTypes()) return Promise.resolve(undefined);

  const endpoint = `${context.graphUrl}::${context.apiKey}`;
  const cached = sectionTypesByEndpoint.get(endpoint);
  if (cached) return cached;

  const pending = context
    .request(GET_SECTION_TYPES_QUERY, {}, undefined, true, context.queryDefaults.slot)
    .then((data: any) => {
      const types = data?.sectionTypes?.possibleTypes;
      if (!Array.isArray(types)) return undefined;
      return new Set((types as { name: string }[]).map(type => type.name));
    })
    .catch(() => {
      // A schema lookup must never stop a page rendering.
      sectionTypesByEndpoint.delete(endpoint);
      return undefined;
    });

  sectionTypesByEndpoint.set(endpoint, pending);
  return pending;
}

/** Like {@linkcode getSectionTypes}, but a slow lookup falls back to `undefined` for this call only. */
function getSectionTypesBounded(
  context: GraphClientContext,
): Promise<ReadonlySet<string> | undefined> {
  let timer: ReturnType<typeof setTimeout>;
  const fallback = new Promise<undefined>(resolve => {
    timer = setTimeout(() => resolve(undefined), SECTION_TYPES_WAIT_MS);
  });
  return Promise.race([getSectionTypes(context), fallback]).finally(() =>
    clearTimeout(timer),
  );
}

// FORMS

/**
 * Fills in the steps of any form the response left unresolved.
 *
 * A form reached through a content area arrives without them, for the reason
 * given on {@linkcode findUnresolvedForms}, and the only way to get them is to
 * ask for that container on its own. Costs one extra fetch per such form, and
 * nothing at all for a form in a composition or one previewed by itself.
 *
 * Mutates in place. Safe because `removeTypePrefix` has already rebuilt every
 * object, so nothing here is shared with a cached response.
 */
async function resolveFormNodes<T>(
  context: GraphClientContext,
  item: T,
  options: {
    damEnabled: boolean;
    taxonomyEnabled?: boolean;
    sectionTypes?: ReadonlySet<string>;
    previewToken?: string;
    cache?: boolean;
    slot?: GraphSlot;
    publishedOnly?: boolean;
  },
): Promise<T> {
  // Grouped by key: one shared form placed twice on a page arrives as two
  // objects, and fetching it once per object would double the round trips.
  const byKey = new Map<string, any[]>();
  for (const form of findUnresolvedForms(item)) {
    const key = form._metadata.key;
    const group = byKey.get(key);
    if (group) group.push(form);
    else byKey.set(key, [form]);
  }
  if (byKey.size === 0) return item;

  const queryOptions = resolveQueryOptions(context, options);

  await Promise.all(
    [...byKey].map(async ([key, forms]) => {
      const { version, locale } = forms[0]._metadata;

      // Version pins the previewed draft; otherwise Graph returns the
      // published container. Key-only, key+version and key+locale are
      // distinct query shapes now, so the query is built per group rather
      // than once — `withQueryCaching` makes repeats free.
      const filter = referenceScalarFilter({
        key,
        ...(version ? { version }
        : locale ? { locale }
        : {}),
      });

      // Built here rather than delegating to `getContent`, which would spend a
      // metadata round trip rediscovering a content type we already know.
      const query = context.platform.contentQuery('single', FORM_CONTAINER_TYPE, {
        ...fragmentContext(context, options.damEnabled, false),
        formsEnabled: true,
        sectionTypes: options.sectionTypes,
        filterShape: filter.filterShape,
        // A pinned version is the draft being previewed, which is not published.
        publishedOnly: options.publishedOnly && !version,
      });

      const response = await context.request(
        query,
        filter.variables,
        options.previewToken,
        queryOptions.cache,
        queryOptions.slot,
      );

      const container = dropUnsetProperties(
        context.platform.normalize(response?._Content?.item),
      );
      const nodes = container?.nodes ?? [];
      forms.forEach(form => {
        form.nodes = nodes;
      });
    }),
  );

  return item;
}

/** A piece of content as Graph answers it, rather than any other object. */
const isContentNode = (value: any): boolean =>
  typeof value?.__typename === 'string' &&
  !!value._metadata &&
  typeof value._metadata === 'object';

/**
 * The values of a content node to walk into.
 *
 * A `json` property holds whatever the editor put there, which may well look
 * like content — walking into it risks rewriting somebody's data.
 */
function walkableValues(node: any): any[] {
  const contentType = getContentType(node.__typename);
  const properties: Record<string, any> =
    contentType && 'properties' in contentType ? (contentType.properties ?? {}) : {};

  return Object.entries(node)
    .filter(([key]) => properties[key]?.type !== 'json')
    .map(([, value]) => value);
}

/** Visits the content at the root of a response and every piece nested in it. */
function forEachContentNode(value: any, visit: (node: any) => void): void {
  if (Array.isArray(value)) {
    value.forEach(entry => forEachContentNode(entry, visit));
    return;
  }
  if (!value || typeof value !== 'object') return;

  if (isContentNode(value)) {
    visit(value);
    walkableValues(value).forEach(nested => forEachContentNode(nested, visit));
    return;
  }

  Object.values(value).forEach(nested => forEachContentNode(nested, visit));
}

/**
 * Moves the aliased `itemMetadata.categories` onto `_metadata`, for the item and
 * for every piece of content nested in it — content areas and the `item` of a
 * content reference carry the same alias.
 */
function hoistCategories(item: any): any {
  forEachContentNode(item, node => {
    const categories = node.itemMetadata?.categories;
    if (categories !== undefined) {
      node._metadata.categories = categories;
      delete node.itemMetadata;
    }
  });
  return item;
}

/** The property types Graph answers with a hollow object rather than with null. */
const HOLLOW_PROPERTY_TYPES = ['contentReference', 'url', 'link'];

/** Whether a value holds nothing at all. `__typename` does not count as a value. */
function isUnset(value: any): boolean {
  if (value === null || value === undefined) return true;
  if (typeof value !== 'object' || Array.isArray(value)) return false;

  return Object.entries(value).every(
    ([key, entry]) => key === '__typename' || isUnset(entry),
  );
}

/**
 * The content type a response node belongs to.
 *
 * A registry key may be namespaced (`graph:Teaser`) while Graph answers with
 * the bare type name, the same mismatch `stripSourcePrefix` handles when
 * queries are generated. Two namespaced keys can share a bare name, and
 * guessing between them would be worse than leaving the node alone.
 */
function resolveContentType(name?: string) {
  // A Graph base type is never registered, and scanning for one costs more
  // than the lookup it would save.
  if (!name || name.startsWith('_')) return undefined;

  const exact = getContentType(name);
  if (exact) return exact;

  const namespaced = getAllContentTypes().filter(
    entry => stripSourcePrefix(entry.key) === name,
  );
  return namespaced.length === 1 ? namespaced[0] : undefined;
}

/**
 * The properties declared for a response node.
 *
 * `_metadata.types` is read alongside `__typename` because a content area may
 * select a contract whose concrete implementations are never registered: Graph
 * answers with the concrete type name, and only the contract knows what its
 * properties are. `removeTypePrefix` un-aliases those fields from the same
 * list. The concrete type wins where both declare a name.
 */
function declaredProperties(node: any, typeKey?: string): Record<string, any> {
  const names: string[] =
    typeKey ? [typeKey] : [node.__typename, ...(node._metadata?.types ?? [])];

  const declared: Record<string, any> = {};
  for (const name of names) {
    const contentType = resolveContentType(name);
    if (!contentType || !('properties' in contentType)) continue;

    for (const [property, definition] of Object.entries(contentType.properties ?? {})) {
      declared[property] ??= definition;
    }
  }
  return declared;
}

/**
 * Replaces a reference, `url` or `link` property with `null` when nothing was
 * filled in. Graph answers those with the full shape and every field null,
 * which is truthy, so a `content.image &&` guard would pass.
 *
 * Which properties those are comes from the content type, not from the shape of
 * the response: an authored `json` payload may look like anything, and the
 * `url` nested inside a reference that does point somewhere must survive.
 *
 * @param typeKey - The content type describing this value. Only an embedded
 *   component needs it; its fragment carries no `__typename` to look it up by.
 */
function dropUnsetProperties(value: any, typeKey?: string): any {
  if (Array.isArray(value)) {
    value.forEach(entry => dropUnsetProperties(entry, typeKey));
    return value;
  }
  if (!value || typeof value !== 'object') return value;

  const properties = declaredProperties(value, typeKey);

  for (const [name, nested] of Object.entries(value)) {
    const property = properties[name];
    // An array of references is declared once, on its items.
    const declared = property?.type === 'array' ? property.items : property;

    if (declared?.type === 'json') {
      // Whatever the editor put there. Not ours to rewrite.
      continue;
    }

    if (declared && HOLLOW_PROPERTY_TYPES.includes(declared.type)) {
      // An empty slot in an array is dropped rather than nulled: the inferred
      // element type is not nullable, and a hole is nothing anyone can render.
      value[name] =
        Array.isArray(nested) ? nested.filter(entry => !isUnset(entry))
        : isUnset(nested) ? null
        : nested;
    }

    // Keep walking: a composition, a content area or a reference's `item` all
    // hold content of their own. Only a component is described by the declared
    // type — a reference's `{ key, url, item }` wrapper is not, and reading the
    // target's schema onto it would null the wrapper's own `url`.
    dropUnsetProperties(
      value[name],
      declared?.type === 'component' ? declared.contentType?.key : undefined,
    );
  }

  return value;
}

// TAXONOMY HIERARCHY RESOLUTION

const TAXONOMY_BATCH_SIZE = 100;

const RESOLVE_TAXONOMY_QUERY = `
query ResolveTaxonomyTerms($keys: [String!]!) {
  _TaxonomyTerm(where: { _metadata: { key: { in: $keys } } }) {
    items {
      _metadata {
        key
        displayName
        description
        taxonomy
        usage
        parent
      }
    }
  }
}
`;

type TermParent = {
  key: string;
  displayName: string | null;
  parent?: TermParent | string | null;
};

type TermMetadata = {
  key: string;
  displayName: string | null;
  description?: string | null;
  taxonomy?: string | null;
  usage?: string | null;
  parent?: TermParent | string | null;
};

type PathEntry = TaxonomyTerm['path'][number];

function toPathEntry(m: TermMetadata): PathEntry {
  return {
    key: m.key,
    displayName: m.displayName,
    description: m.description ?? null,
    taxonomy: m.taxonomy ?? null,
    usage: m.usage ?? null,
  };
}

function buildPath(meta: TermMetadata, allMeta: Map<string, TermMetadata>): PathEntry[] {
  const path: PathEntry[] = [];
  const visited = new Set<string>();

  path.push(toPathEntry(meta));
  visited.add(meta.key);

  let parent: TermParent | string | null | undefined = meta.parent;
  while (parent) {
    if (typeof parent === 'object') {
      if (visited.has(parent.key)) break;
      visited.add(parent.key);
      const parentMeta = allMeta.get(parent.key);
      path.unshift(
        parentMeta ?
          toPathEntry(parentMeta)
        : {
            key: parent.key,
            displayName: parent.displayName,
            description: null,
            taxonomy: null,
            usage: null,
          },
      );
      parent = parent.parent;
    } else {
      const parentKey = extractTermKey(parent);
      const parentMeta = allMeta.get(parentKey);
      if (!parentMeta || visited.has(parentMeta.key)) break;
      visited.add(parentMeta.key);
      path.unshift(toPathEntry(parentMeta));
      parent = parentMeta.parent;
    }
  }

  return path;
}

function metadataToTaxonomyTerm(
  key: string,
  meta: TermMetadata | undefined,
  allMeta?: Map<string, TermMetadata>,
): TaxonomyTerm {
  if (!meta) {
    return {
      key,
      displayName: null,
      description: null,
      taxonomy: null,
      usage: null,
      sortOrder: null,
      isAvailable: null,
      isSelectable: null,
      path: [{ key, displayName: null, description: null, taxonomy: null, usage: null }],
    };
  }

  return {
    key,
    displayName: meta.displayName,
    description: meta.description ?? null,
    taxonomy: meta.taxonomy ?? null,
    usage: meta.usage ?? null,
    sortOrder: null,
    isAvailable: null,
    isSelectable: null,
    path: buildPath(meta, allMeta ?? new Map()),
  };
}

/**
 * Per-endpoint, per-locale cache for resolved taxonomy terms.
 *
 * Taxonomy terms change rarely compared to content, so caching them for the
 * lifetime of the process avoids redundant `_TaxonomyTerm` queries when
 * multiple content items share the same categories (e.g., 20 items on a page).
 *
 * Follows the same pattern as {@linkcode sectionTypesByEndpoint}.
 */
const taxonomyTermCache = new Map<string, Map<string, TaxonomyTerm>>();
const taxonomyMetadataByKey = new Map<string, Map<string, TermMetadata>>();

function taxonomyCacheKey(
  context: GraphClientContext,
  locale: string | undefined,
): string {
  return `${context.graphUrl}::${context.apiKey}::${locale ?? ''}`;
}

export function clearTaxonomyCache(): void {
  taxonomyTermCache.clear();
  taxonomyMetadataByKey.clear();
}

function extractTermKey(uri: string): string {
  const lastSlash = uri.lastIndexOf('/');
  return lastSlash >= 0 ? uri.slice(lastSlash + 1) : uri;
}

function shortenCategoryKeys(item: any): void {
  const categories: string[] | undefined = item?._metadata?.categories;
  if (categories) {
    item._metadata.categories = categories.map(extractTermKey);
  }
}

/** Every piece of content in a response that carries categories, however deep. */
function categorizedNodes(value: any): any[] {
  const found: any[] = [];
  forEachContentNode(value, node => {
    if (node._metadata.categories) found.push(node);
  });
  return found;
}

async function resolveTaxonomyTerms(
  context: GraphClientContext,
  termKeys: string[],
  locale: string | undefined,
): Promise<TaxonomyTerm[] | undefined> {
  if (termKeys.length === 0) return [];

  const cacheKey = taxonomyCacheKey(context, locale);
  let localCache = taxonomyTermCache.get(cacheKey);
  if (!localCache) {
    localCache = new Map();
    taxonomyTermCache.set(cacheKey, localCache);
  }

  const cached: TaxonomyTerm[] = [];
  const uncachedKeys: string[] = [];

  for (const uri of [...new Set(termKeys)]) {
    const hit = localCache.get(uri);
    if (hit) {
      cached.push(hit);
    } else {
      uncachedKeys.push(uri);
    }
  }

  if (uncachedKeys.length > 0) {
    try {
      let metaCache = taxonomyMetadataByKey.get(cacheKey);
      if (!metaCache) {
        metaCache = new Map();
        taxonomyMetadataByKey.set(cacheKey, metaCache);
      }

      const uriToKey = new Map(uncachedKeys.map(uri => [uri, extractTermKey(uri)]));

      const keysToFetch = new Set<string>();
      for (const shortKey of uriToKey.values()) {
        if (!metaCache.has(shortKey)) {
          keysToFetch.add(shortKey);
        }
      }

      const MAX_ANCESTOR_DEPTH = 20;
      for (let depth = 0; depth < MAX_ANCESTOR_DEPTH && keysToFetch.size > 0; depth++) {
        const queryKeys = [...keysToFetch];
        keysToFetch.clear();

        const batches: string[][] = [];
        for (let i = 0; i < queryKeys.length; i += TAXONOMY_BATCH_SIZE) {
          batches.push(queryKeys.slice(i, i + TAXONOMY_BATCH_SIZE));
        }

        const batchResults = await Promise.all(
          batches.map(batch =>
            context.request(
              RESOLVE_TAXONOMY_QUERY,
              { keys: batch, ...(locale && { locale }) },
              undefined,
              true,
            ),
          ),
        );

        for (const data of batchResults) {
          const items: Array<{ _metadata: TermMetadata }> =
            data?._TaxonomyTerm?.items ?? [];
          for (const item of items) {
            metaCache.set(item._metadata.key, item._metadata);
            if (item._metadata.parent && typeof item._metadata.parent === 'string') {
              const parentKey = extractTermKey(item._metadata.parent);
              if (!metaCache.has(parentKey)) {
                keysToFetch.add(parentKey);
              }
            }
          }
        }
      }

      for (const uri of uncachedKeys) {
        const shortKey = uriToKey.get(uri)!;
        const term = metadataToTaxonomyTerm(shortKey, metaCache.get(shortKey), metaCache);
        localCache.set(uri, term);
      }
    } catch (err) {
      logWarning(
        'Taxonomy hierarchy resolution failed; resolvedCategories will be undefined',
      );
      return undefined;
    }
  }

  return termKeys.map(
    key => localCache!.get(key) ?? metadataToTaxonomyTerm(extractTermKey(key), undefined),
  );
}

/**
 * Resolves and shortens taxonomy categories on a response, for the content at
 * its root and for everything nested in it — content areas and the `item` of a
 * content reference carry categories of their own.
 *
 * @param resolve Fill in `_metadata.resolvedCategories`, which costs a
 *   `_TaxonomyTerm` query for terms not already cached.
 * @param locale Locale to resolve against for content that doesn't state one.
 */
async function applyTaxonomy(
  context: GraphClientContext,
  root: any,
  { resolve, locale }: { resolve: boolean; locale?: string },
): Promise<void> {
  const nodes = categorizedNodes(root);

  if (resolve) {
    // Warm the term cache once per locale, so the per-node pass below resolves
    // from memory instead of issuing one query per piece of content.
    const keysByLocale = new Map<string | undefined, string[]>();
    for (const node of nodes) {
      const nodeLocale = node._metadata.locale ?? locale;
      const keys = keysByLocale.get(nodeLocale) ?? [];
      keys.push(...node._metadata.categories);
      keysByLocale.set(nodeLocale, keys);
    }

    await Promise.all(
      [...keysByLocale].map(([nodeLocale, keys]) =>
        resolveTaxonomyTerms(context, keys, nodeLocale),
      ),
    );

    await Promise.all(
      nodes.map(async node => {
        const categories: string[] = node._metadata.categories;
        node._metadata.resolvedCategories =
          categories.length ?
            await resolveTaxonomyTerms(
              context,
              categories,
              node._metadata.locale ?? locale,
            )
          : [];
      }),
    );
  }

  nodes.forEach(shortenCategoryKeys);
}

// METADATA

/** Applies a `dam` or `taxonomy` setting to what the schema probe detected. */
const resolveMode = (mode: DamMode | TaxonomyMode, detected: boolean): boolean =>
  mode === 'on' ? true
  : mode === 'off' ? false
  : detected;

/**
 * Fetches the content type metadata for a given content input.
 *
 * @param context - The client performing the request.
 * @param filter - The scalar filter identifying the content.
 * @param queryOptions - The request settings, already resolved against the defaults.
 * @param previewToken - Optional preview token for fetching preview content.
 * @param variation - The variation filter. Takes the input rather than a
 *   `VariationMode` so the `$vN` values travel with the declarations; a mode
 *   alone knows how many variables the query declares but not what they are.
 * @returns The content type, whether DAM is enabled, and whether this page
 *   needs the Optimizely Forms fragments.
 */
async function getContentMetaData(
  context: GraphClientContext,
  filter: ScalarFilter,
  queryOptions: ResolvedQueryOptions,
  previewToken?: string,
  variation?: GraphVariationInput,
) {
  // Skip if forms aren't registered; local lookup, no round trip.
  const mayRenderForms = isContentTypeRegistered(FORM_CONTAINER_TYPE);

  const query = context.platform.metadataQuery(
    filter.filterShape,
    getVariationMode(variation),
    mayRenderForms,
    queryOptions.publishedOnly,
  );
  const variables = {
    ...filter.variables,
    ...getVariationVariables(variation),
    ...(mayRenderForms && { withForms: true }),
  };

  const [data, sectionTypes] = await Promise.all([
    context.request(
      query,
      variables,
      previewToken,
      queryOptions.cache,
      queryOptions.slot,
      queryOptions.stored,
    ),
    getSectionTypesBounded(context),
  ]);

  const { contentTypeName, damDetected, taxonomyDetected, formsOnPage } =
    context.platform.readMetadata(data);
  const { dam, taxonomy } = context.fragmentDefaults;
  const damEnabled = resolveMode(dam, damDetected);
  const taxonomyEnabled = resolveMode(taxonomy, taxonomyDetected);

  // The probe covers a form in a composition. Content type checks cover
  // the form container itself and forms in content areas.
  const needsForms =
    mayRenderForms &&
    (formsOnPage ||
      (typeof contentTypeName === 'string' &&
        (isFormContentType(contentTypeName) ||
          contentTypeCanHoldForms(contentTypeName))));

  if (!contentTypeName) {
    return {
      contentTypeName: null,
      damEnabled,
      taxonomyEnabled,
      formsEnabled: needsForms,
      sectionTypes,
    };
  }

  if (typeof contentTypeName !== 'string') {
    throw new GraphResponseError(
      "Returned type is not 'string'. This might be a bug in the SDK. Try again later. If the error persists, contact Optimizely support",
      {
        request: {
          query,
          variables,
        },
      },
    );
  }

  return {
    contentTypeName,
    damEnabled,
    taxonomyEnabled,
    formsEnabled: needsForms,
    sectionTypes,
  };
}

// CONTENT FETCHING

/**
 * Hosts that have matched content, or have already been warned about. A wrong
 * host empties every page, so one warning per host is enough; a host that has
 * matched once is known good and never warns.
 */
const checkedHosts = new Set<string>();

/** Every item published at a URL path. See `GraphClient.getContentByPath`. */
export async function getContentByPath<T = any>(
  context: GraphClientContext,
  path: string,
  options?: GraphGetContentOptions,
) {
  const queryOptions = resolveQueryOptions(context, options);

  return withGetContentByPathSpan(path, queryOptions.cache, async span => {
    const filter = pathScalarFilter(path, queryOptions.host);
    const varMode = getVariationMode(options?.variation);
    const variationVars = getVariationVariables(options?.variation);
    const variables = { ...filter.variables, ...variationVars };

    const { contentTypeName, damEnabled, taxonomyEnabled, formsEnabled, sectionTypes } =
      await getContentMetaData(
        context,
        filter,
        queryOptions,
        undefined,
        options?.variation,
      );

    const host = filter.variables.host as string | undefined;

    if (!contentTypeName) {
      span.setAttribute(SemanticAttributes.OPTI_CONTENT_FOUND, false);
      if (host && !checkedHosts.has(host)) {
        checkedHosts.add(host);
        logWarning(
          `No content found at "${path}" for host "${host}". If every page is empty, check that host ` +
            'matches an application URL in the CMS, including the scheme (e.g. "https://www.example.com"). ' +
            'Shown once per host.',
          {
            [SemanticAttributes.OPTI_HOST]: host,
            [SemanticAttributes.OPTI_CONTENT_PATH]: path,
          },
        );
      }
      return [];
    }

    if (host) checkedHosts.add(host);

    span.setAttribute(SemanticAttributes.OPTI_CONTENT_TYPE, contentTypeName);

    try {
      const query = context.platform.contentQuery('multiple', contentTypeName, {
        ...fragmentContext(context, damEnabled, taxonomyEnabled),
        formsEnabled,
        sectionTypes,
        filterShape: filter.filterShape,
        variationMode: varMode,
        publishedOnly: queryOptions.publishedOnly,
      });

      const response = (await context.request(
        query,
        variables,
        undefined,
        queryOptions.cache,
        queryOptions.slot,
        queryOptions.stored,
      )) as ItemsResponse<T>;

      const items = await Promise.all(
        response?._Content?.items.map((item: unknown) =>
          resolveFormNodes(
            context,
            dropUnsetProperties(hoistCategories(context.platform.normalize(item))),
            {
              damEnabled,
              taxonomyEnabled,
              sectionTypes,
              cache: queryOptions.cache,
              slot: queryOptions.slot,
              publishedOnly: queryOptions.publishedOnly,
            },
          ),
        ) ?? [],
      );

      await applyTaxonomy(context, items, {
        resolve: !!queryOptions.resolveTaxonomy && taxonomyEnabled,
      });

      return items;
    } catch (error) {
      if (error instanceof GraphMissingContentTypeError) {
        return [];
      }
      throw error;
    }
  });
}

/** The draft a preview token points at. See `GraphClient.getPreviewContent`. */
export async function getPreviewContent(
  context: GraphClientContext,
  params: PreviewParams,
  options?: GraphGetPreviewOptions,
) {
  return withGetPreviewContentSpan(params, async span => {
    const filter = previewScalarFilter(params);
    const queryOptions = resolveQueryOptions(context, options);

    // A preview exists to show the draft, so the published filter never applies here.
    const { contentTypeName, damEnabled, taxonomyEnabled, formsEnabled, sectionTypes } =
      await getContentMetaData(
        context,
        filter,
        { ...queryOptions, cache: false, publishedOnly: false },
        params.preview_token,
        { include: 'ALL' },
      );

    if (!contentTypeName) {
      throw new GraphResponseError(
        `Content with key '${params.key}' could not be found. Verify it exists in the CMS.`,
        {
          request: {
            variables: filter.variables,
            query: context.platform.metadataQuery(filter.filterShape, 'all'),
          },
        },
      );
    }

    span.setAttribute(SemanticAttributes.OPTI_CONTENT_TYPE, contentTypeName);

    const mediaToken = options?.forceMediaToken ? params.preview_token : undefined;

    setContext({
      previewToken: params.preview_token,
      mediaToken,
      version: params.ver,
      locale: params.loc,
      type: contentTypeName,
      key: params.key,
      mode: params.ctx,
    });

    const query = context.platform.contentQuery('single', contentTypeName, {
      ...fragmentContext(context, damEnabled, taxonomyEnabled),
      formsEnabled,
      sectionTypes,
      filterShape: filter.filterShape,
      variationMode: 'all',
      publishedOnly: false,
    });

    const response = await context.request(
      query,
      filter.variables,
      params.preview_token,
      false,
      queryOptions.slot,
      queryOptions.stored,
    );

    const result = await resolveFormNodes(
      context,
      dropUnsetProperties(
        hoistCategories(context.platform.normalize(response?._Content?.item)),
      ),
      {
        damEnabled,
        taxonomyEnabled,
        sectionTypes,
        previewToken: params.preview_token,
        cache: false,
        slot: queryOptions.slot,
        publishedOnly: false,
      },
    );

    await applyTaxonomy(context, result, {
      resolve: !!queryOptions.resolveTaxonomy && taxonomyEnabled,
      locale: params.loc,
    });

    return decorateWithContext(result, {
      edit: params.ctx === 'edit',
      preview_token: params.preview_token,
      ...(mediaToken && { media_token: mediaToken }),
    });
  });
}

/** One item, addressed by reference. See `GraphClient.getContent`. */
export async function getContent(
  context: GraphClientContext,
  reference: string | GraphReference,
  options?: GraphGetItemOptions,
) {
  const ref = typeof reference === 'string' ? parseGraphReference(reference) : reference;

  return withGetContentSpan(ref, async span => {
    const previewToken = options?.previewToken;

    // A preview is uncacheable unless the caller insists.
    const queryOptions = resolveQueryOptions(
      context,
      options,
      previewToken ? { cache: false } : {},
    );

    const filter = referenceScalarFilter(ref);

    // A preview token or a pinned version asks for one exact version, which is
    // rarely the published one.
    const publishedOnly = queryOptions.publishedOnly && !previewToken && !ref.version;

    const { contentTypeName, damEnabled, taxonomyEnabled, formsEnabled, sectionTypes } =
      await getContentMetaData(
        context,
        filter,
        { ...queryOptions, publishedOnly },
        previewToken,
      );

    if (!contentTypeName) {
      span.setAttribute(SemanticAttributes.OPTI_CONTENT_FOUND, false);
      return null;
    }

    span.setAttribute(SemanticAttributes.OPTI_CONTENT_TYPE, contentTypeName);

    try {
      const query = context.platform.contentQuery('single', contentTypeName, {
        ...fragmentContext(context, damEnabled, taxonomyEnabled),
        formsEnabled,
        sectionTypes,
        filterShape: filter.filterShape,
        publishedOnly,
      });

      const response = await context.request(
        query,
        filter.variables,
        previewToken,
        queryOptions.cache,
        queryOptions.slot,
        queryOptions.stored,
      );

      const result = await resolveFormNodes(
        context,
        dropUnsetProperties(
          hoistCategories(context.platform.normalize(response?._Content?.item)),
        ),
        {
          damEnabled,
          taxonomyEnabled,
          sectionTypes,
          previewToken,
          cache: queryOptions.cache,
          slot: queryOptions.slot,
          publishedOnly,
        },
      );

      await applyTaxonomy(context, result, {
        resolve: !!queryOptions.resolveTaxonomy && taxonomyEnabled,
        locale: ref.locale,
      });

      return result;
    } catch (error) {
      if (error instanceof GraphMissingContentTypeError) {
        return null;
      }
      throw error;
    }
  });
}

// NAVIGATION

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
) {
  const queryOptions = resolveQueryOptions(context, options);
  const { filter, locales } = linksFilter(reference, queryOptions.host, options);

  const variables = { ...filter.variables, locale: toLocaleEnumValues(locales) };
  const publishedOnly = queryOptions.publishedOnly && !filter.variables.version;
  const query = getLinksQuery('GetPath', filter.filterShape, publishedOnly);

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
  if (!GRAPHQL_NAME.test(key))
    throw new OptimizelyGraphError(`Invalid orderBy field "${key}"`);
  if (typeof value === 'object') return `${key}: ${serializeOrderBy(value as object)}`;
  if (typeof value !== 'string' || !ORDER_DIRECTIONS.has(value))
    throw new OptimizelyGraphError(
      `Invalid orderBy direction for "${key}": expected 'ASC' or 'DESC'`,
    );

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
) {
  const orderBy = options?.orderBy;

  const queryOptions = resolveQueryOptions(context, options);
  const { filter, locales } = linksFilter(reference, queryOptions.host, options);

  const variables = { ...filter.variables, locale: toLocaleEnumValues(locales) };
  const publishedOnly = queryOptions.publishedOnly && !filter.variables.version;
  const orderByClause = orderBy && serializeOrderBy(orderBy);
  const query = getItemsQuery(
    'GetItems',
    filter.filterShape,
    publishedOnly,
    orderByClause,
  );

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

  const hasValue = (item: (typeof items)[number]) =>
    (item._metadata as Record<string, unknown> | undefined)?.[sortField] != null;

  return [...items.filter(hasValue), ...items.filter(it => !hasValue(it))];
}
