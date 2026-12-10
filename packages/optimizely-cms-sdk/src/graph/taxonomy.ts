import { logWarning } from '../telemetry/index.js';
import type { GraphClientContext, TaxonomyTerm } from './options.js';
import { type ContentNode, contentNodes, mapContentNodes } from './contentNodes.js';

const TAXONOMY_BATCH_SIZE = 100;
const MAX_ANCESTOR_DEPTH = 20;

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

type TaxonomyTermsResponse = {
  _TaxonomyTerm?: { items?: Array<{ _metadata: TermMetadata }> | null } | null;
} | null;

type PathEntry = TaxonomyTerm['path'][number];

// TERMS

const extractTermKey = (uri: string): string => {
  const lastSlash = uri.lastIndexOf('/');
  return lastSlash >= 0 ? uri.slice(lastSlash + 1) : uri;
};

const toPathEntry = (meta: TermMetadata): PathEntry => ({
  key: meta.key,
  displayName: meta.displayName,
  description: meta.description ?? null,
  taxonomy: meta.taxonomy ?? null,
  usage: meta.usage ?? null,
});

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

// CACHES

/**
 * Per-endpoint, per-locale cache for resolved taxonomy terms.
 *
 * Taxonomy terms change rarely compared to content, so caching them for the
 * lifetime of the process avoids redundant `_TaxonomyTerm` queries when
 * multiple content items share the same categories (e.g., 20 items on a page).
 *
 * Follows the same pattern as the section types lookup.
 */
const taxonomyTermCache = new Map<string, Map<string, TaxonomyTerm>>();
const taxonomyMetadataByKey = new Map<string, Map<string, TermMetadata>>();

const taxonomyCacheKey = (
  context: GraphClientContext,
  locale: string | undefined,
): string => `${context.graphUrl}::${context.apiKey}::${locale ?? ''}`;

/** The cache for one endpoint and locale, created on first use */
function cacheFor<T>(caches: Map<string, Map<string, T>>, key: string): Map<string, T> {
  const existing = caches.get(key);
  if (existing) return existing;

  const created = new Map<string, T>();
  caches.set(key, created);
  return created;
}

/** Empties the resolved taxonomy term caches */
export function clearTaxonomyCache(): void {
  taxonomyTermCache.clear();
  taxonomyMetadataByKey.clear();
}

// RESOLUTION

async function fetchTermMetadata(
  context: GraphClientContext,
  keys: string[],
  locale: string | undefined,
): Promise<TermMetadata[]> {
  const batches = Array.from(
    { length: Math.ceil(keys.length / TAXONOMY_BATCH_SIZE) },
    (_, index) =>
      keys.slice(index * TAXONOMY_BATCH_SIZE, (index + 1) * TAXONOMY_BATCH_SIZE),
  );

  const responses = await Promise.all(
    batches.map(batch =>
      context.request(
        RESOLVE_TAXONOMY_QUERY,
        { keys: batch, ...(locale && { locale }) },
        undefined,
        true,
      ),
    ),
  );

  return responses.flatMap(data =>
    ((data as TaxonomyTermsResponse)?._TaxonomyTerm?.items ?? []).map(
      item => item._metadata,
    ),
  );
}

/** Fetches the metadata of the given terms and of every ancestor not yet cached */
async function fillMetadataCache(
  context: GraphClientContext,
  shortKeys: string[],
  { metaCache, locale }: { metaCache: Map<string, TermMetadata>; locale?: string },
): Promise<void> {
  const keysToFetch = new Set(shortKeys.filter(shortKey => !metaCache.has(shortKey)));

  for (let depth = 0; depth < MAX_ANCESTOR_DEPTH && keysToFetch.size > 0; depth++) {
    const queryKeys = [...keysToFetch];
    keysToFetch.clear();

    for (const meta of await fetchTermMetadata(context, queryKeys, locale)) {
      metaCache.set(meta.key, meta);
      if (meta.parent && typeof meta.parent === 'string') {
        const parentKey = extractTermKey(meta.parent);
        if (!metaCache.has(parentKey)) keysToFetch.add(parentKey);
      }
    }
  }
}

async function resolveTaxonomyTerms(
  context: GraphClientContext,
  termKeys: string[],
  locale: string | undefined,
): Promise<TaxonomyTerm[] | undefined> {
  if (termKeys.length === 0) return [];

  const cacheKey = taxonomyCacheKey(context, locale);
  const localCache = cacheFor(taxonomyTermCache, cacheKey);
  const uncachedKeys = [...new Set(termKeys)].filter(uri => !localCache.has(uri));

  if (uncachedKeys.length > 0) {
    try {
      const metaCache = cacheFor(taxonomyMetadataByKey, cacheKey);
      await fillMetadataCache(context, uncachedKeys.map(extractTermKey), {
        metaCache,
        locale,
      });

      for (const uri of uncachedKeys) {
        const shortKey = extractTermKey(uri);
        const term = metadataToTaxonomyTerm(shortKey, metaCache.get(shortKey), metaCache);
        localCache.set(uri, term);
      }
    } catch {
      logWarning(
        'Taxonomy hierarchy resolution failed; resolvedCategories will be undefined',
      );
      return undefined;
    }
  }

  return termKeys.map(
    key => localCache.get(key) ?? metadataToTaxonomyTerm(extractTermKey(key), undefined),
  );
}

/** The resolved terms of each node, resolving each locale's terms in one pass first */
async function resolveNodeCategories(
  context: GraphClientContext,
  nodes: ContentNode[],
  locale: string | undefined,
): Promise<Map<ContentNode, TaxonomyTerm[] | undefined>> {
  // Warm the term cache once per locale, so the per-node pass below resolves
  // from memory instead of issuing one query per piece of content.
  const keysByLocale = nodes.reduce((acc, node) => {
    const nodeLocale = node._metadata.locale ?? locale;
    return acc.set(nodeLocale, [
      ...(acc.get(nodeLocale) ?? []),
      ...(node._metadata.categories ?? []),
    ]);
  }, new Map<string | undefined, string[]>());

  await Promise.all(
    [...keysByLocale].map(([nodeLocale, keys]) =>
      resolveTaxonomyTerms(context, keys, nodeLocale),
    ),
  );

  const entries = await Promise.all(
    nodes.map(async node => {
      const categories = node._metadata.categories ?? [];
      const terms =
        categories.length ?
          await resolveTaxonomyTerms(context, categories, node._metadata.locale ?? locale)
        : [];
      return [node, terms] as const;
    }),
  );
  return new Map(entries);
}

/**
 * Resolves and shortens taxonomy categories on a response, for the content at
 * its root and for everything nested in it — content areas and the `item` of a
 * content reference carry categories of their own. Returns a copy.
 *
 * @param resolve Fill in `_metadata.resolvedCategories`, which costs a
 *   `_TaxonomyTerm` query for terms not already cached.
 * @param locale Locale to resolve against for content that doesn't state one.
 */
export async function applyTaxonomy(
  context: GraphClientContext,
  root: unknown,
  { resolve, locale }: { resolve: boolean; locale?: string },
): Promise<unknown> {
  const nodes = contentNodes(root).filter(node => node._metadata.categories);
  const resolved =
    resolve ?
      await resolveNodeCategories(context, nodes, locale)
    : new Map<ContentNode, TaxonomyTerm[] | undefined>();

  return mapContentNodes(root, node => {
    const { categories } = node._metadata;
    if (!categories) return node;

    return {
      ...node,
      _metadata: {
        ...node._metadata,
        categories: categories.map(extractTermKey),
        ...(resolved.has(node) && { resolvedCategories: resolved.get(node) }),
      },
    };
  });
}
