import type { AnyContentType } from '../model/contentTypes.js';
import { getContentType, isContentTypeRegistered } from '../model/contentTypeRegistry.js';
import { isContract } from '../model/index.js';
import { getKeyName } from '../util/baseTypeUtil.js';
import { contentTypeNeedsForms } from '../util/queryUtils.js';
import { GraphMissingContentTypeError } from './error.js';
import type { ScalarFilter } from './filters.js';
import { finishContent } from './finishContent.js';
import type { AnyItemsOptions } from './itemsOptions.js';
import { toOrderByClause } from './itemsSort.js';
import { getContentMetaData } from './metadata.js';
import { linksRequest } from './navigation.js';
import {
  type GraphClientContext,
  type GraphReference,
  type ResolvedQueryOptions,
  fragmentContext,
} from './options.js';
import { fetchAllPages, resolveLimit } from './paging.js';
import { FORM_CONTAINER_TYPE, getItemsQuery } from './queries.js';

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
  const key = getKeyName(type);
  const entry = getContentType(key);

  if (!entry || isContract(entry)) throw new GraphMissingContentTypeError(key);
  return entry;
}

// Only the parent was probed for forms, so the children's type decides on its own.
const childrenCanHoldForms = (contentType: AnyContentType): boolean =>
  isContentTypeRegistered(FORM_CONTAINER_TYPE) &&
  (contentTypeNeedsForms(contentType.key) || contentType.baseType === '_experience');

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

  // A list in gives a list out.
  const finish = async (items: unknown[]) =>
    (await finishContent(context, items, {
      damEnabled,
      taxonomyEnabled,
      sectionTypes,
      cache: queryOptions.cache,
      slot: queryOptions.slot,
      publishedOnly: queryOptions.publishedOnly,
      resolveTaxonomy: queryOptions.resolveTaxonomy,
    })) as unknown[];

  return { query, field: contentType.key, finish };
}

// ITEMS

/** The children of a page, as link metadata or, with `type`, as full content. See `GraphClient.getItems`. */
export async function getItems(
  context: GraphClientContext,
  reference: string | GraphReference,
  options?: AnyItemsOptions,
): Promise<unknown[] | null> {
  const contentType =
    options && 'type' in options ? resolveChildType(options.type) : undefined;
  const maxItems = resolveLimit(options?.limit);
  const orderByClause = toOrderByClause(options?.sort, contentType);

  const { queryOptions, filter, variables } = linksRequest(context, reference, options);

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
