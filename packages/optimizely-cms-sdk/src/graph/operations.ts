import type { ItemsResponse } from './createQuery.js';
import { GraphResponseError, GraphMissingContentTypeError } from './error.js';
import {
  pathScalarFilter,
  previewScalarFilter,
  referenceScalarFilter,
  getVariationMode,
  getVariationVariables,
} from './filters.js';
import { setContext } from '../context/config.js';
import { SemanticAttributes, logWarning } from '../telemetry/index.js';
import {
  withGetContentByPathSpan,
  withGetPreviewContentSpan,
  withGetContentSpan,
} from '../telemetry/spans.js';
import {
  type GraphClientContext,
  type GraphGetContentOptions,
  type GraphGetItemOptions,
  type GraphGetPreviewOptions,
  type GraphReference,
  type PreviewParams,
  fragmentContext,
  parseGraphReference,
  resolveQueryOptions,
} from './options.js';
import { decorateWithContext } from './queries.js';
import { dropUnsetProperties, hoistCategories } from './contentNodes.js';
import { resolveFormNodes } from './formNodes.js';
import { applyTaxonomy } from './taxonomy.js';
import { getContentMetaData } from './metadata.js';

export { getPath, getItems } from './navigation.js';

type ItemResponse = { _Content?: { item?: unknown } | null } | null;

/** One raw Graph item in the shape renderers expect, with categories hoisted and unset properties nulled */
const normalizeItem = (context: GraphClientContext, item: unknown): unknown =>
  dropUnsetProperties(hoistCategories(context.platform.normalize(item)));

// CONTENT FETCHING

/**
 * Hosts that have matched content, or have already been warned about. A wrong
 * host empties every page, so one warning per host is enough; a host that has
 * matched once is known good and never warns.
 */
const checkedHosts = new Set<string>();

/** Warns once per host when a path finds nothing, since a wrong host empties every page */
function warnAboutEmptyHost(path: string, host: string | undefined): void {
  if (!host || checkedHosts.has(host)) return;

  checkedHosts.add(host);
  logWarning(
    `No content found at "${path}" for host "${host}". If every page is empty, check that host ` +
      'matches an application URL in the CMS, including the scheme (e.g. "https://www.example.com"). ' +
      'Shown once per host.',
    {
      [SemanticAttributes.OPTI_HOST]: host,
      [SemanticAttributes.OPTI_CONTENT_PATH]: path,
    },
  );
}

/** Every item published at a URL path. See `GraphClient.getContentByPath`. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any, @typescript-eslint/no-unnecessary-type-parameters -- public API
export async function getContentByPath<T = any>(
  context: GraphClientContext,
  path: string,
  options?: GraphGetContentOptions,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- public API
): Promise<any[]> {
  const queryOptions = resolveQueryOptions(context, options);

  return withGetContentByPathSpan(path, queryOptions.cache, async span => {
    const filter = pathScalarFilter(path, queryOptions.host);
    const varMode = getVariationMode(options?.variation);
    const variationVars = getVariationVariables(options?.variation);
    const variables = { ...filter.variables, ...variationVars };

    const { contentTypeName, damEnabled, taxonomyEnabled, formsEnabled, sectionTypes } =
      await getContentMetaData(context, filter, {
        queryOptions,
        variation: options?.variation,
      });

    const host = filter.variables.host as string | undefined;

    if (!contentTypeName) {
      span.setAttribute(SemanticAttributes.OPTI_CONTENT_FOUND, false);
      warnAboutEmptyHost(path, host);
      return [];
    }

    if (host) checkedHosts.add(host);

    span.setAttribute(SemanticAttributes.OPTI_CONTENT_TYPE, contentTypeName);

    try {
      const query = context.platform.contentQuery('multiple', contentTypeName, {
        ...fragmentContext(context, damEnabled, taxonomyEnabled),
        formsEnabled,
        sectionTypes,
        filterShape: filter.filterShape,
        variationMode: varMode,
        publishedOnly: queryOptions.publishedOnly,
      });

      const response = (await context.request(
        query,
        variables,
        undefined,
        queryOptions.cache,
        queryOptions.slot,
        queryOptions.stored,
      )) as ItemsResponse<T> | undefined;

      const items = await Promise.all(
        response?._Content?.items.map((item: unknown) =>
          resolveFormNodes(context, normalizeItem(context, item), {
            damEnabled,
            taxonomyEnabled,
            sectionTypes,
            cache: queryOptions.cache,
            slot: queryOptions.slot,
            publishedOnly: queryOptions.publishedOnly,
          }),
        ) ?? [],
      );

      return (await applyTaxonomy(context, items, {
        resolve: !!queryOptions.resolveTaxonomy && taxonomyEnabled,
      })) as unknown[];
    } catch (error) {
      if (error instanceof GraphMissingContentTypeError) {
        return [];
      }
      throw error;
    }
  });
}

/** The draft a preview token points at. See `GraphClient.getPreviewContent`. */
export const getPreviewContent = async (
  context: GraphClientContext,
  params: PreviewParams,
  options?: GraphGetPreviewOptions,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- public API
): Promise<any> =>
  withGetPreviewContentSpan(params, async span => {
    const filter = previewScalarFilter(params);
    const queryOptions = resolveQueryOptions(context, options);

    // A preview exists to show the draft, so the published filter never applies here.
    const { contentTypeName, damEnabled, taxonomyEnabled, formsEnabled, sectionTypes } =
      await getContentMetaData(context, filter, {
        queryOptions: { ...queryOptions, cache: false, publishedOnly: false },
        previewToken: params.preview_token,
        variation: { include: 'ALL' },
      });

    if (!contentTypeName) {
      throw new GraphResponseError(
        `Content with key '${params.key}' could not be found. Verify it exists in the CMS.`,
        {
          request: {
            variables: filter.variables,
            query: context.platform.metadataQuery(filter.filterShape, {
              variationMode: 'all',
            }),
          },
        },
      );
    }

    span.setAttribute(SemanticAttributes.OPTI_CONTENT_TYPE, contentTypeName);

    const mediaToken = options?.forceMediaToken ? params.preview_token : undefined;

    setContext({
      previewToken: params.preview_token,
      mediaToken,
      version: params.ver,
      locale: params.loc,
      type: contentTypeName,
      key: params.key,
      mode: params.ctx,
    });

    const query = context.platform.contentQuery('single', contentTypeName, {
      ...fragmentContext(context, damEnabled, taxonomyEnabled),
      formsEnabled,
      sectionTypes,
      filterShape: filter.filterShape,
      variationMode: 'all',
      publishedOnly: false,
    });

    const response = (await context.request(
      query,
      filter.variables,
      params.preview_token,
      false,
      queryOptions.slot,
      queryOptions.stored,
    )) as ItemResponse;

    const result = await resolveFormNodes(
      context,
      normalizeItem(context, response?._Content?.item),
      {
        damEnabled,
        taxonomyEnabled,
        sectionTypes,
        previewToken: params.preview_token,
        cache: false,
        slot: queryOptions.slot,
        publishedOnly: false,
      },
    );

    const withTaxonomy = await applyTaxonomy(context, result, {
      resolve: !!queryOptions.resolveTaxonomy && taxonomyEnabled,
      locale: params.loc,
    });

    return decorateWithContext(withTaxonomy, {
      edit: params.ctx === 'edit',
      preview_token: params.preview_token,
      ...(mediaToken && { media_token: mediaToken }),
    });
  });

/** One item, addressed by reference. See `GraphClient.getContent`. */
export async function getContent(
  context: GraphClientContext,
  reference: string | GraphReference,
  options?: GraphGetItemOptions,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- public API
): Promise<any> {
  const ref = typeof reference === 'string' ? parseGraphReference(reference) : reference;

  return withGetContentSpan(ref, async span => {
    const previewToken = options?.previewToken;

    // A preview is uncacheable unless the caller insists.
    const queryOptions = resolveQueryOptions(
      context,
      options,
      previewToken ? { cache: false } : {},
    );

    const filter = referenceScalarFilter(ref);

    // A preview token or a pinned version asks for one exact version, which is
    // rarely the published one.
    const isPublishedOnly = queryOptions.publishedOnly && !previewToken && !ref.version;

    const { contentTypeName, damEnabled, taxonomyEnabled, formsEnabled, sectionTypes } =
      await getContentMetaData(context, filter, {
        queryOptions: { ...queryOptions, publishedOnly: isPublishedOnly },
        previewToken,
      });

    if (!contentTypeName) {
      span.setAttribute(SemanticAttributes.OPTI_CONTENT_FOUND, false);
      return null;
    }

    span.setAttribute(SemanticAttributes.OPTI_CONTENT_TYPE, contentTypeName);

    try {
      const query = context.platform.contentQuery('single', contentTypeName, {
        ...fragmentContext(context, damEnabled, taxonomyEnabled),
        formsEnabled,
        sectionTypes,
        filterShape: filter.filterShape,
        publishedOnly: isPublishedOnly,
      });

      const response = (await context.request(
        query,
        filter.variables,
        previewToken,
        queryOptions.cache,
        queryOptions.slot,
        queryOptions.stored,
      )) as ItemResponse;

      const result = await resolveFormNodes(
        context,
        normalizeItem(context, response?._Content?.item),
        {
          damEnabled,
          taxonomyEnabled,
          sectionTypes,
          previewToken,
          cache: queryOptions.cache,
          slot: queryOptions.slot,
          publishedOnly: isPublishedOnly,
        },
      );

      return await applyTaxonomy(context, result, {
        resolve: !!queryOptions.resolveTaxonomy && taxonomyEnabled,
        locale: ref.locale,
      });
    } catch (error) {
      if (error instanceof GraphMissingContentTypeError) {
        return null;
      }
      throw error;
    }
  });
}
