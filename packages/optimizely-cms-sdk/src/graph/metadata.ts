import { isContentTypeRegistered } from '../model/contentTypeRegistry.js';
import { isFormContentType } from '../model/formContentTypes.js';
import { contentTypeCanHoldForms } from '../util/queryUtils.js';
import { GraphResponseError } from './error.js';
import {
  type ScalarFilter,
  type GraphVariationInput,
  getVariationMode,
  getVariationVariables,
} from './filters.js';
import type {
  DamMode,
  GraphClientContext,
  ResolvedQueryOptions,
  TaxonomyMode,
} from './options.js';
import type { MetadataResponse } from './platform.js';
import { FORM_CONTAINER_TYPE } from './queries.js';
import { getSectionTypesBounded } from './sectionTypes.js';

/** What a content fetch needs to know before it builds the content query. */
export type ContentMetadataResult = {
  contentTypeName: string | null;
  damEnabled: boolean;
  taxonomyEnabled: boolean;
  formsEnabled: boolean;
  sectionTypes: ReadonlySet<string> | undefined;
};

/** Applies a `dam` or `taxonomy` setting to what the schema probe detected. */
const resolveMode = (mode: DamMode | TaxonomyMode, isDetected: boolean): boolean =>
  mode === 'on' ? true
  : mode === 'off' ? false
  : isDetected;

/**
 * Fetches the content type metadata for a given content input.
 *
 * @param context - The client performing the request.
 * @param filter - The scalar filter identifying the content.
 * @param options.queryOptions - The request settings, already resolved against the defaults.
 * @param options.previewToken - Optional preview token for fetching preview content.
 * @param options.variation - The variation filter. Takes the input rather than a
 *   `VariationMode` so the `$vN` values travel with the declarations; a mode
 *   alone knows how many variables the query declares but not what they are.
 * @returns The content type, whether DAM is enabled, and whether this page
 *   needs the Optimizely Forms fragments.
 */
export async function getContentMetaData(
  context: GraphClientContext,
  filter: ScalarFilter,
  {
    queryOptions,
    previewToken,
    variation,
  }: {
    queryOptions: ResolvedQueryOptions;
    previewToken?: string;
    variation?: GraphVariationInput;
  },
): Promise<ContentMetadataResult> {
  // Skip if forms aren't registered; local lookup, no round trip.
  const canRenderForms = isContentTypeRegistered(FORM_CONTAINER_TYPE);

  const query = context.platform.metadataQuery(filter.filterShape, {
    variationMode: getVariationMode(variation),
    withForms: canRenderForms,
    publishedOnly: queryOptions.publishedOnly,
  });
  const variables = {
    ...filter.variables,
    ...getVariationVariables(variation),
    ...(canRenderForms && { withForms: true }),
  };

  const [data, sectionTypes] = await Promise.all([
    context.request(
      query,
      variables,
      previewToken,
      queryOptions.cache,
      queryOptions.slot,
      queryOptions.stored,
    ),
    getSectionTypesBounded(context),
  ]);

  const { contentTypeName, damDetected, taxonomyDetected, formsOnPage } =
    context.platform.readMetadata(data as MetadataResponse);
  const { dam, taxonomy } = context.fragmentDefaults;
  const isDamEnabled = resolveMode(dam, damDetected);
  const isTaxonomyEnabled = resolveMode(taxonomy, taxonomyDetected);

  // The probe covers a form in a composition. Content type checks cover
  // the form container itself and forms in content areas.
  const shouldFetchForms =
    canRenderForms &&
    (formsOnPage ||
      (typeof contentTypeName === 'string' &&
        (isFormContentType(contentTypeName) ||
          contentTypeCanHoldForms(contentTypeName))));

  const settings = {
    damEnabled: isDamEnabled,
    taxonomyEnabled: isTaxonomyEnabled,
    formsEnabled: shouldFetchForms,
    sectionTypes,
  };

  if (!contentTypeName) return { contentTypeName: null, ...settings };

  if (typeof contentTypeName !== 'string') {
    throw new GraphResponseError(
      "Returned type is not 'string'. This might be a bug in the SDK. Try again later. If the error persists, contact Optimizely support",
      { request: { query, variables } },
    );
  }

  return { contentTypeName, ...settings };
}
