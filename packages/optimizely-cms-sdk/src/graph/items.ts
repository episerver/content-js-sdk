import type { AnyContentType } from '../model/contentTypes.js';
import { getContentType, isContentTypeRegistered } from '../model/contentTypeRegistry.js';
import { isFormContentType } from '../model/formContentTypes.js';
import { isContract } from '../model/index.js';
import { contentTypeCanHoldForms } from '../util/queryUtils.js';
import { normalizeItem } from './contentNodes.js';
import { GraphMissingContentTypeError } from './error.js';
import { type ScalarFilter, toLocaleEnumValues } from './filters.js';
import { resolveFormNodes } from './formNodes.js';
import type { GraphGetItemsOptions, GraphGetTypedItemsOptions } from './itemsOptions.js';
import { toOrderByClause } from './itemsSort.js';
import { getContentMetaData } from './metadata.js';
import { linksFilter } from './navigation.js';
import {
  type GraphClientContext,
  type GraphReference,
  type ResolvedQueryOptions,
  fragmentContext,
  resolveQueryOptions,
} from './options.js';
import { fetchAllPages, resolveLimit } from './paging.js';
import { FORM_CONTAINER_TYPE, getItemsQuery } from './queries.js';
import { applyTaxonomy } from './taxonomy.js';

type ItemsResponse = {
  _Content?: {
    item?: {
      _id?: string | null;
      _link?: Record<string, { total?: number; items: unknown[] } | null>;
    } | null;
  } | null;
};

/** How children are asked for, and finished once every page is in. */
type ItemsSelection = {
  query: string;
  /** The `_link` field the children come back under. */
  field: string;
  finish: (items: unknown[]) => Promise<unknown[]>;
};

type SelectionInput = {
  filter: ScalarFilter;
  queryOptions: ResolvedQueryOptions;
  orderByClause: string;
};

// UNTYPED

const linkSelection = ({
  filter,
  queryOptions,
  orderByClause,
}: SelectionInput): ItemsSelection => ({
  query: getItemsQuery('GetItems', filter.filterShape, {
    publishedOnly: queryOptions.publishedOnly,
    orderByClause,
  }),
  field: '_Page',
  finish: async items => items,
});

// TYPED

function resolveChildType(type: AnyContentType | string): AnyContentType {
  const key = typeof type === 'string' ? type : type.key;
  const entry = getContentType(key);

  if (!entry || isContract(entry)) throw new GraphMissingContentTypeError(key);
  return entry;
}

// Only the parent was probed for forms, so the children's type decides on its own.
const childrenCanHoldForms = (contentType: AnyContentType): boolean =>
  isContentTypeRegistered(FORM_CONTAINER_TYPE) &&
  (isFormContentType(contentType.key) ||
    contentTypeCanHoldForms(contentType.key) ||
    contentType.baseType === '_experience');

/** `null` when the parent doesn't exist. */
async function contentSelection(
  context: GraphClientContext,
  contentType: AnyContentType,
  { filter, queryOptions, orderByClause }: SelectionInput,
): Promise<ItemsSelection | null> {
  // Finds whether the parent exists, and the capabilities the fragments depend on.
  const { contentTypeName, damEnabled, taxonomyEnabled, sectionTypes } =
    await getContentMetaData(context, filter, { queryOptions });
  if (!contentTypeName) return null;

  const query = context.platform.contentQuery('children', contentType.key, {
    ...fragmentContext(context, damEnabled, taxonomyEnabled),
    formsEnabled: childrenCanHoldForms(contentType),
    sectionTypes,
    filterShape: filter.filterShape,
    publishedOnly: queryOptions.publishedOnly,
    orderByClause,
  });

  const finish = async (items: unknown[]): Promise<unknown[]> => {
    const resolved = await Promise.all(
      items.map(item =>
        resolveFormNodes(context, normalizeItem(context.platform, item), {
          damEnabled,
          taxonomyEnabled,
          sectionTypes,
          cache: queryOptions.cache,
          slot: queryOptions.slot,
          publishedOnly: queryOptions.publishedOnly,
        }),
      ),
    );

    // applyTaxonomy maps over the array it is given, so an array comes back.
    return (await applyTaxonomy(context, resolved, {
      resolve: !!queryOptions.resolveTaxonomy && taxonomyEnabled,
    })) as unknown[];
  };

  return { query, field: contentType.key, finish };
}

// ITEMS

/** The children of a page, as link metadata or, with `type`, as full content. See `GraphClient.getItems`. */
export async function getItems(
  context: GraphClientContext,
  reference: string | GraphReference,
  options?: GraphGetItemsOptions | GraphGetTypedItemsOptions<AnyContentType | string>,
): Promise<unknown[] | null> {
  const contentType =
    options && 'type' in options ? resolveChildType(options.type) : undefined;
  const maxItems = resolveLimit(options?.limit);
  const orderByClause = toOrderByClause(options?.sort, contentType);

  const resolvedOptions = resolveQueryOptions(context, options);
  const { filter, locales } = linksFilter(reference, resolvedOptions.host, options);
  const queryOptions = {
    ...resolvedOptions,
    publishedOnly: resolvedOptions.publishedOnly && !filter.variables.version,
  };
  const variables = { ...filter.variables, locale: toLocaleEnumValues(locales) };

  const input = { filter, queryOptions, orderByClause };
  const selection =
    contentType ?
      await contentSelection(context, contentType, input)
    : linkSelection(input);
  if (!selection) return null;

  const items = await fetchAllPages(async ({ skip, limit }) => {
    const data = (await context.request(
      selection.query,
      { ...variables, skip, limit },
      undefined,
      queryOptions.cache,
      queryOptions.slot,
      queryOptions.stored,
    )) as ItemsResponse;
    const parent = data._Content?.item;

    return parent?._id ? (parent._link?.[selection.field] ?? { items: [] }) : null;
  }, maxItems);

  return items && selection.finish(items);
}
