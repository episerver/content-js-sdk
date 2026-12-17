import {
  createQueryContext,
  type FragmentOptions,
  type QueryContext,
} from './queryUtils.js';
import { getAllContentTypes, getRegistryVersion } from '../model/contentTypeRegistry.js';
import type { FilterShape, VariationMode } from '../graph/filters.js';

const queryCache = new Map<string, string>();
let cachedRegistryVersion = getRegistryVersion();

/** The lenient option bag the query builders accept. */
type QueryOptions = Partial<QueryContext> &
  FragmentOptions & {
    filterShape?: FilterShape;
    variationMode?: VariationMode;
    publishedOnly?: boolean;
    orderByClause?: string;
  };

/** One item, several items, or one page of a page's children. */
export type QueryKind = 'single' | 'multiple' | 'children';

type QueryGenerator = (contentType: string, options?: QueryOptions) => string;

const getFilterHash = (typeFilter: (key: string) => boolean): string =>
  getAllContentTypes()
    .filter(ct => typeFilter('key' in ct ? ct.key : ''))
    .map(ct => ('key' in ct ? ct.key : ''))
    .sort()
    .join(',');

const getVariationModeKey = (mode?: VariationMode): string => {
  if (!mode || mode === 'none') return 'none';
  if (mode === 'all') return 'all';
  return `some-${mode.count}${mode.includeOriginal ? '-orig' : ''}`;
};

/**
 * Builds the cache key from every setting that can change the generated query.
 *
 * Defaults come from `createQueryContext`, the same helper the generator uses,
 * so a key and the query it points at cannot disagree about what a missing
 * option means.
 */
function createCacheKey(
  queryType: QueryKind,
  contentType: string,
  options: QueryOptions = {},
): string {
  const {
    damEnabled,
    maxThreshold,
    expandContracts,
    formsEnabled,
    taxonomyEnabled,
    typeFilter,
    sectionTypes,
    richTextFormat,
    compositionDepth,
  } = createQueryContext(options);
  const {
    includeBaseFragments = true,
    filterShape,
    variationMode,
    publishedOnly = false,
    orderByClause,
  } = options;

  const filterPart = typeFilter ? `:${getFilterHash(typeFilter)}` : '';
  // Which types own a `composition` changes the query, and differs per endpoint.
  const sectionPart = sectionTypes ? `:${[...sectionTypes].sort().join(',')}` : '';
  const shapePart = filterShape ? `:${filterShape}` : '';
  const variationPart = `:${getVariationModeKey(variationMode)}`;
  const publishedPart = publishedOnly ? ':published' : '';
  const orderByPart = orderByClause ? `:${orderByClause}` : '';

  return (
    [
      queryType,
      contentType,
      damEnabled,
      maxThreshold,
      expandContracts,
      formsEnabled,
      taxonomyEnabled,
      includeBaseFragments,
      richTextFormat,
      compositionDepth,
    ].join(':') +
    filterPart +
    sectionPart +
    shapePart +
    variationPart +
    publishedPart +
    orderByPart
  );
}

/**
 * Higher-order function that wraps query generation with caching.
 * Returns cached query if available, otherwise generates and caches it.
 */
export const withQueryCaching =
  (queryType: QueryKind, generateQuery: QueryGenerator): QueryGenerator =>
  (contentType: string, options?: QueryOptions): string => {
    // Queries are built from the registry, so a change makes every entry stale.
    if (cachedRegistryVersion !== getRegistryVersion()) {
      queryCache.clear();
      cachedRegistryVersion = getRegistryVersion();
    }

    const cacheKey = createCacheKey(queryType, contentType, options);
    const cached = queryCache.get(cacheKey);
    if (cached) return cached;

    const query = generateQuery(contentType, options);
    queryCache.set(cacheKey, query);
    return query;
  };
