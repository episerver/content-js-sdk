import { OptimizelyGraphError } from './error.js';
import {
  type ItemsSort,
  type ItemsSortKey,
  type OrderDirection,
  ITEMS_SORT_FIELDS,
} from './options.js';

type ResolvedSortKey = { field: string; direction: OrderDirection };

const DEFAULT_SORT: ItemsSort = 'sortOrder';
const TIE_BREAKER: ResolvedSortKey = { field: 'key', direction: 'ASC' };
const ORDER_DIRECTIONS: readonly string[] = ['ASC', 'DESC'];

const isKeyList = (sort: ItemsSort): sort is readonly ItemsSortKey[] =>
  Array.isArray(sort);

// Fields and directions are inlined into the query text, so both are checked to prevent injection.
function resolveKey(key: ItemsSortKey): ResolvedSortKey {
  const { by, direction = 'ASC' } = typeof key === 'string' ? { by: key } : key;

  if (!ITEMS_SORT_FIELDS.includes(by)) {
    throw new OptimizelyGraphError(
      `Invalid sort field "${by}". Use one of: ${ITEMS_SORT_FIELDS.join(', ')}`,
    );
  }
  if (!ORDER_DIRECTIONS.includes(direction)) {
    throw new OptimizelyGraphError(
      `Invalid sort direction for "${by}": expected 'ASC' or 'DESC'`,
    );
  }

  return { field: by, direction };
}

/** The `orderBy` argument for a `getItems` sort, ending with a tie-breaker on key. */
export function toOrderByClause(sort: ItemsSort = DEFAULT_SORT): string {
  const keys = (isKeyList(sort) ? sort : [sort]).map(resolveKey);
  // A repeated field can never decide an order, and Graph rejects duplicate input fields.
  const uniqueKeys = keys.filter(
    (key, index) => keys.findIndex(it => it.field === key.field) === index,
  );
  const fields = [...uniqueKeys, TIE_BREAKER].map(it => `${it.field}: ${it.direction}`);

  return `{ _metadata: { ${fields.join(', ')} } }`;
}
