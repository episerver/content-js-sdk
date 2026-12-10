import { isRecord } from '../util/general.js';
import { referenceScalarFilter } from './filters.js';
import {
  type GraphClientContext,
  type GraphSlot,
  fragmentContext,
  resolveQueryOptions,
} from './options.js';
import {
  type FormContainer,
  FORM_CONTAINER_TYPE,
  findUnresolvedForms,
} from './queries.js';
import { dropUnsetProperties } from './contentNodes.js';

/** How the forms of one response are fetched, matching the request that returned it */
export type FormNodeOptions = {
  damEnabled: boolean;
  taxonomyEnabled?: boolean;
  sectionTypes?: ReadonlySet<string>;
  previewToken?: string;
  cache?: boolean;
  slot?: GraphSlot;
  publishedOnly?: boolean;
};

type ItemResponse = { _Content?: { item?: unknown } | null } | null;

/** The steps of one form container, fetched on its own. */
async function fetchFormNodes(
  context: GraphClientContext,
  { key, version, locale }: FormContainer['_metadata'],
  options: FormNodeOptions,
): Promise<unknown> {
  const queryOptions = resolveQueryOptions(context, options);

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

  const response = (await context.request(
    query,
    filter.variables,
    options.previewToken,
    queryOptions.cache,
    queryOptions.slot,
  )) as ItemResponse;

  const container = dropUnsetProperties(
    context.platform.normalize(response?._Content?.item),
  );
  return isRecord(container) ? (container.nodes ?? []) : [];
}

/** Copies a response, giving each listed form the steps fetched for it */
function withFormNodes(value: unknown, nodesByForm: Map<unknown, unknown>): unknown {
  if (Array.isArray(value)) return value.map(entry => withFormNodes(entry, nodesByForm));
  if (!isRecord(value)) return value;

  const copy = Object.fromEntries(
    Object.entries(value).map(([key, entry]) => [key, withFormNodes(entry, nodesByForm)]),
  );
  return nodesByForm.has(value) ? { ...copy, nodes: nodesByForm.get(value) } : copy;
}

/**
 * Fills in the steps of any form the response left unresolved.
 *
 * A form reached through a content area arrives without them, for the reason
 * given on {@linkcode findUnresolvedForms}, and the only way to get them is to
 * ask for that container on its own. Costs one extra fetch per such form, and
 * nothing at all for a form in a composition or one previewed by itself.
 */
export async function resolveFormNodes(
  context: GraphClientContext,
  item: unknown,
  options: FormNodeOptions,
): Promise<unknown> {
  // Grouped by key: one shared form placed twice on a page arrives as two
  // objects, and fetching it once per object would double the round trips.
  const formsByKey = findUnresolvedForms(item).reduce(
    (acc, form) =>
      acc.set(form._metadata.key, [...(acc.get(form._metadata.key) ?? []), form]),
    new Map<string, FormContainer[]>(),
  );
  if (formsByKey.size === 0) return item;

  const fetched = await Promise.all(
    [...formsByKey.values()].map(async forms => {
      const nodes = await fetchFormNodes(context, forms[0]._metadata, options);
      return forms.map(form => [form, nodes] as const);
    }),
  );

  return withFormNodes(item, new Map(fetched.flat()));
}
