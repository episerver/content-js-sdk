import type { AnyContentType } from '../model/contentTypes.js';
import type { AnyProperty } from '../model/properties.js';
import type { GraphGetLinksOptions, OrderDirection } from './options.js';

// SORT FIELDS

export const ITEMS_SORT_FIELDS = [
  'sortOrder',
  'displayName',
  'published',
  'created',
  'lastModified',
] as const;

export const SORTABLE_PROPERTY_TYPES = [
  'string',
  'integer',
  'float',
  'boolean',
  'dateTime',
] as const;

export const SORTABLE_INDEXING_TYPES = ['queryable', 'searchable'] as const;

/** A metadata field `getItems` can sort children by. */
export type ItemsSortField = (typeof ITEMS_SORT_FIELDS)[number];

type PropertiesOf<TContentType> =
  TContentType extends { properties: infer P extends Record<string, AnyProperty> } ? P
  : {};

/**
 * The properties of a content type that `getItems` can sort by: strings, numbers,
 * booleans and dates whose `indexingType` is `'queryable'` or `'searchable'`.
 */
export type SortableProperty<TContentType extends AnyContentType> = {
  [K in keyof PropertiesOf<TContentType>]: PropertiesOf<TContentType>[K] extends (
    {
      type: (typeof SORTABLE_PROPERTY_TYPES)[number];
      indexingType: (typeof SORTABLE_INDEXING_TYPES)[number];
    }
  ) ?
    K
  : never;
}[keyof PropertiesOf<TContentType>] &
  string;

// SORT

/**
 * One key to sort children by. A bare field name sorts ascending. `property` keys
 * need the `type` option.
 */
export type ItemsSortKey<TProperty extends string = never> =
  | ItemsSortField
  | { by: ItemsSortField; direction?: OrderDirection }
  | { property: TProperty; direction?: OrderDirection };

/**
 * The order of the children `getItems` returns: one key, or several in priority order.
 *
 * ```ts
 * 'displayName'
 * { by: 'published', direction: 'DESC' }
 * [{ by: 'published', direction: 'DESC' }, 'displayName']
 * { property: 'publishDate', direction: 'DESC' } // with `type`
 * ```
 */
export type ItemsSort<TProperty extends string = never> =
  | ItemsSortKey<TProperty>
  | ReadonlyArray<ItemsSortKey<TProperty>>;

// OPTIONS

/** The sort and size settings `getItems` takes with or without `type`. */
type ItemsQueryOptions<TProperty extends string = never> = {
  /**
   * The order of the children. Ties are broken by key and locale, so the order is stable.
   * @default 'sortOrder'
   */
  sort?: ItemsSort<TProperty>;
  /** The most children to return. When not set, every child is returned. */
  limit?: number;
};

export type GraphGetItemsOptions = GraphGetLinksOptions & ItemsQueryOptions;

/**
 * Options for `getItems` that return the children of one content type, as full content.
 *
 * ```ts
 * { type: ArticlePage, sort: { property: 'publishDate', direction: 'DESC' } }
 * ```
 */
export type GraphGetTypedItemsOptions<TType extends AnyContentType | string> =
  GraphGetLinksOptions &
    ItemsQueryOptions<TType extends AnyContentType ? SortableProperty<TType> : string> & {
      /** The content type of the children to return. Children of other types are left out. */
      type: TType;
    };

/** Every options shape `getItems` accepts, as its implementation sees them. */
export type AnyItemsOptions =
  | GraphGetItemsOptions
  | GraphGetTypedItemsOptions<AnyContentType | string>;
