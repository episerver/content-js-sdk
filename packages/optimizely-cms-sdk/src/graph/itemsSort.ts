import type { AnyProperty } from '../model/properties.js';
import { OptimizelyGraphError } from './error.js';
import {
  type ItemsSort,
  type ItemsSortKey,
  ITEMS_SORT_FIELDS,
  SORTABLE_INDEXING_TYPES,
  SORTABLE_PROPERTY_TYPES,
} from './itemsOptions.js';
import type { OrderDirection } from './options.js';

/** The content type whose properties `property` sort keys refer to. */
type SortTarget = { key: string; properties?: Record<string, AnyProperty> };

type ResolvedSortKey = {
  scope: 'metadata' | 'property';
  field: string;
  direction: OrderDirection;
};

const DEFAULT_SORT: ItemsSortKey = 'sortOrder';
// Unique together: each language version of a child shares its key.
const TIE_BREAKERS: readonly ResolvedSortKey[] = [
  { scope: 'metadata', field: 'key', direction: 'ASC' },
  { scope: 'metadata', field: 'locale', direction: 'ASC' },
];
const ORDER_DIRECTIONS = ['ASC', 'DESC'] as const;

const isOneOf = <T extends string>(values: readonly T[], value: unknown): value is T =>
  values.some(it => it === value);

const isKeyList = (
  sort: ItemsSort<string>,
): sort is ReadonlyArray<ItemsSortKey<string>> => Array.isArray(sort);

// VALIDATION

// Fields and directions are inlined into the query text, so all of them are checked to prevent injection.
function checkDirection(
  field: string,
  direction: OrderDirection = 'ASC',
): OrderDirection {
  if (!isOneOf(ORDER_DIRECTIONS, direction)) {
    throw new OptimizelyGraphError(
      `Invalid sort direction for "${field}": expected 'ASC' or 'DESC'`,
    );
  }

  return direction;
}

function checkSortableProperty(name: string, target: SortTarget | undefined): void {
  if (!target) {
    throw new OptimizelyGraphError(
      `Sorting by property "${name}" needs the \`type\` option`,
    );
  }

  const property =
    target.properties && Object.hasOwn(target.properties, name) ?
      target.properties[name]
    : undefined;

  if (!property) {
    throw new OptimizelyGraphError(
      `Content type "${target.key}" has no property "${name}" to sort by`,
    );
  }
  if (!isOneOf(SORTABLE_PROPERTY_TYPES, property.type)) {
    throw new OptimizelyGraphError(
      `Property "${name}" of "${target.key}" is a ${property.type} property, which Graph can't sort by. ` +
        `Sort by a ${SORTABLE_PROPERTY_TYPES.join(', ')} property`,
    );
  }
  if (!isOneOf(SORTABLE_INDEXING_TYPES, property.indexingType)) {
    throw new OptimizelyGraphError(
      `Property "${name}" of "${target.key}" can't be sorted by: set its indexingType to 'queryable' or 'searchable'`,
    );
  }
}

function resolveKey(key: ItemsSortKey<string>, target?: SortTarget): ResolvedSortKey {
  if (typeof key === 'object' && 'property' in key) {
    checkSortableProperty(key.property, target);
    return {
      scope: 'property',
      field: key.property,
      direction: checkDirection(key.property, key.direction),
    };
  }

  const { by, direction } =
    typeof key === 'string' ? { by: key, direction: undefined } : key;

  if (!isOneOf(ITEMS_SORT_FIELDS, by)) {
    throw new OptimizelyGraphError(
      `Invalid sort field "${by}". Use one of: ${ITEMS_SORT_FIELDS.join(', ')}`,
    );
  }

  return { scope: 'metadata', field: by, direction: checkDirection(by, direction) };
}

// SERIALIZATION

const formatKeys = (keys: readonly ResolvedSortKey[]): string[] =>
  keys.map(it => `${it.field}: ${it.direction}`);

/** The top-level `orderBy` entries, with every metadata key in one `_metadata` group. */
function toOrderByEntries(keys: readonly ResolvedSortKey[]): string[] {
  const metadataCount = keys.filter(it => it.scope === 'metadata').length;
  const start =
    metadataCount ? keys.findIndex(it => it.scope === 'metadata') : keys.length;
  const end = start + metadataCount;
  const metadataKeys = keys.slice(start, end);

  // `_metadata` can appear only once in an input object, so its keys can't be split up.
  if (metadataKeys.some(it => it.scope !== 'metadata')) {
    throw new OptimizelyGraphError(
      'Sort by metadata fields one after another: Graph takes them as one group, so a property key cannot sit between them',
    );
  }

  // The tie-breakers can only come last when the metadata group does.
  const metadataGroup =
    end === keys.length ? [...metadataKeys, ...TIE_BREAKERS] : metadataKeys;

  return [
    ...formatKeys(keys.slice(0, start)),
    `_metadata: { ${formatKeys(metadataGroup).join(', ')} }`,
    ...formatKeys(keys.slice(end)),
  ];
}

/**
 * The `orderBy` argument for a `getItems` sort. `target` is the content type
 * `property` keys refer to; without it, they are rejected.
 */
export function toOrderByClause(
  sort: ItemsSort<string> = [],
  target?: SortTarget,
): string {
  const requested = isKeyList(sort) ? sort : [sort];
  const keys = (requested.length > 0 ? requested : [DEFAULT_SORT]).map(it =>
    resolveKey(it, target),
  );
  // A repeated field can never decide an order, and Graph rejects duplicate input fields.
  const uniqueKeys = keys.filter(
    (key, index) =>
      keys.findIndex(it => it.scope === key.scope && it.field === key.field) === index,
  );

  return `{ ${toOrderByEntries(uniqueKeys).join(', ')} }`;
}
