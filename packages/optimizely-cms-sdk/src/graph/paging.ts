import { OptimizelyGraphError } from './error.js';

/** Graph's maximum `limit`. */
const GRAPH_PAGE_SIZE = 100;

/** One page of children, or `null` when the parent doesn't exist. */
type ItemsPage<TItem> = { total?: number; items: TItem[] } | null;

type PageRequest = { skip: number; limit: number };

// QUERY TEXT

/** The variables a paged children query declares, filled by {@linkcode fetchAllPages}. */
export const PAGE_VAR_DECLS = '$limit: Int, $skip: Int';

/** The arguments that sort and size one page of children. */
export const pageArguments = (orderByClause: string | undefined): string =>
  `${orderByClause ? `orderBy: ${orderByClause}, ` : ''}limit: $limit, skip: $skip`;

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
 * Fetches up to `maxItems` children: the first page, then the rest in parallel.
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
  const wanted = Math.min(total, maxItems);

  // Every page uses the same sort, ending with a unique key, so pages never overlap.
  const otherPages = await Promise.all(
    remainingPageStarts(items.length, wanted).map(skip =>
      fetchPage({ skip, limit: pageLimit(skip) }),
    ),
  );

  return [...items, ...otherPages.flatMap(it => it?.items ?? [])];
}
