import { OptimizelyGraphError } from './error.js';
import { PUBLISHED_PREDICATE } from './filters.js';
import { chunk } from '../util/general.js';

/** Graph's maximum `limit`. */
const GRAPH_PAGE_SIZE = 100;

/** Graph serves only the first 10,000 hits with skip/limit, and `_link` takes no cursor. */
const GRAPH_MAX_HITS = 10_000;

/** How many pages are requested at once, to stay clear of Graph's rate limits. */
const PARALLEL_PAGES = 5;

/** One page of children, or `null` when the parent doesn't exist. */
type ItemsPage<TItem> = { total?: number; items: TItem[] } | null;

type PageRequest = { skip: number; limit: number };

// QUERY TEXT

/** The variables a paged children query declares, filled by {@linkcode fetchAllPages}. */
export const PAGE_VAR_DECLS = '$limit: Int, $skip: Int';

/**
 * The arguments that filter, sort and size one page of children. The parent's
 * status filter doesn't reach `_link`, so children need their own.
 */
export function pageArguments({
  orderByClause,
  publishedOnly,
}: {
  orderByClause?: string;
  publishedOnly?: boolean;
}): string {
  const where = publishedOnly ? `where: ${PUBLISHED_PREDICATE}, ` : '';
  const orderBy = orderByClause ? `orderBy: ${orderByClause}, ` : '';

  return `${where}${orderBy}limit: $limit, skip: $skip`;
}

// FETCHING

/** The `limit` option as a number of children, `Infinity` when not set. Throws for anything else. */
export function resolveLimit(limit: number | undefined): number {
  if (limit === undefined) return Infinity;
  if (!Number.isInteger(limit) || limit < 1) {
    throw new OptimizelyGraphError(`Invalid limit ${limit}: expected a positive integer`);
  }

  return limit;
}

const remainingPageStarts = (start: number, wanted: number): number[] =>
  Array.from(
    { length: Math.max(0, Math.ceil((wanted - start) / GRAPH_PAGE_SIZE)) },
    (_, index) => start + index * GRAPH_PAGE_SIZE,
  );

/**
 * Fetches up to `maxItems` children, and never more than 10,000: the first page, then
 * the rest in parallel.
 * Returns `null` when the first page reports a missing parent.
 */
export async function fetchAllPages<TItem>(
  fetchPage: (page: PageRequest) => Promise<ItemsPage<TItem>>,
  maxItems: number,
): Promise<TItem[] | null> {
  const pageLimit = (skip: number): number => Math.min(GRAPH_PAGE_SIZE, maxItems - skip);

  const firstPage = await fetchPage({ skip: 0, limit: pageLimit(0) });
  if (!firstPage) return null;

  const { items, total = items.length } = firstPage;
  const wanted = Math.min(total, maxItems, GRAPH_MAX_HITS);

  const fetchFrom = (skip: number) => fetchPage({ skip, limit: pageLimit(skip) });

  // Pages share one sort. It ends with a unique key and locale unless a property key
  // follows the metadata ones, so only then can tied children shift between pages.
  const otherPages = await chunk(
    remainingPageStarts(items.length, wanted),
    PARALLEL_PAGES,
  ).reduce<Promise<Array<ItemsPage<TItem>>>>(
    async (acc, group) => [...(await acc), ...(await Promise.all(group.map(fetchFrom)))],
    Promise.resolve([]),
  );

  return [...items, ...otherPages.flatMap(it => it?.items ?? [])];
}
