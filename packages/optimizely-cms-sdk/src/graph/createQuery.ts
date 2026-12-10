import { withQueryCaching } from '../util/cache.js';
import { SemanticAttributes } from '../telemetry/index.js';
import { startSingleQuerySpan, startMultipleQuerySpan } from '../telemetry/spans.js';
import {
  queryGenerationDuration,
  queryGenerationCount,
  QueryType,
  recordMetrics,
} from '../telemetry/metrics.js';
import {
  type FilterShape,
  type VariationMode,
  LOCALE_CLAUSE,
  getFilterVarDecls,
  getFilterWhereClause,
  getVariationVarDecls,
  getVariationClause,
} from './filters.js';
import {
  type FragmentOptions,
  type QueryContext,
  createQueryContext,
} from '../util/queryUtils.js';
import { createFragment } from './createFragment.js';

// TYPE DEFINITIONS

export type ItemsResponse<T> = {
  _Content: {
    items: Array<
      {
        __typename: string;
        _metadata: {
          variation: string;
        };
      } & T
    >;
  };
};

/**
 * The public shape callers pass to the query builders: every field optional, so
 * a caller only states what it cares about. It is turned into a strict
 * {@linkcode QueryContext} once, at the boundary, and never rebuilt after that.
 */
export type QueryOptions = Partial<QueryContext> &
  FragmentOptions & {
    filterShape?: FilterShape;
    variationMode?: VariationMode;
    publishedOnly?: boolean;
  };

// QUERY BUILDERS

type QueryKind = 'single' | 'multiple';

const QUERY_KINDS = {
  single: {
    opNames: { 'by-key': 'GetContent', 'by-path': 'GetContentByPath' },
    defaultShape: 'by-key',
    field: 'item',
    queryType: QueryType.SINGLE,
    startSpan: startSingleQuerySpan,
  },
  multiple: {
    opNames: { 'by-key': 'ListContent', 'by-path': 'GetContentByPath' },
    defaultShape: 'by-path',
    field: 'items',
    queryType: QueryType.MULTIPLE,
    startSpan: startMultipleQuerySpan,
  },
} satisfies Record<
  QueryKind,
  {
    opNames: Record<FilterShape, string>;
    defaultShape: FilterShape;
    field: string;
    queryType: QueryKind;
    startSpan: typeof startSingleQuerySpan;
  }
>;

/** Builds the query text for one kind of query, recording its generation metrics */
function generateContentQuery(
  kind: QueryKind,
  contentType: string,
  options: QueryOptions = {},
): string {
  const { opNames, defaultShape, field, queryType, startSpan } = QUERY_KINDS[kind];
  const ctx = createQueryContext(options);
  const filterShape = options.filterShape ?? defaultShape;
  const variationMode = options.variationMode ?? 'none';
  const span = startSpan(contentType, ctx.damEnabled, ctx.formsEnabled);
  const startTime = span ? performance.now() : 0;

  const { fragments } = createFragment(contentType, {
    ctx,
    includeBaseFragments: options.includeBaseFragments,
    insideComposition: options.insideComposition,
  });
  const fragmentName = fragments.length > 0 ? '...' + contentType : '';

  const filterVars = getFilterVarDecls(filterShape);
  const variationVars = getVariationVarDecls(variationMode);
  const allVars = [filterVars, variationVars].filter(Boolean).join(', ');
  const whereClause = getFilterWhereClause(filterShape, options.publishedOnly);
  const variationClause = getVariationClause(variationMode);

  const query = `
${fragments.join('\n')}
query ${opNames[filterShape]}(${allVars}) {
  _Content(${whereClause}${LOCALE_CLAUSE}${variationClause}) {
    ${field} {
      __typename
      ${fragmentName}
      _metadata {
        variation
      }
    }
  }
}
  `;

  if (span) {
    recordMetrics(queryGenerationDuration, queryGenerationCount, startTime, {
      [SemanticAttributes.OPTI_QUERY_TYPE]: queryType,
      [SemanticAttributes.OPTI_CONTENT_TYPE]: contentType,
      [SemanticAttributes.OPTI_DAM_ENABLED]: ctx.damEnabled,
    });
    span.end();
  }

  return query;
}

/**
 * Generates a complete GraphQL query for fetching one item.
 *
 * @param contentType - The key of the content type to query.
 * @param options - Query metadata options controlling fragment and DAM behavior.
 * @returns A string representing the GraphQL query.
 */
export const createSingleContentQuery = withQueryCaching(
  'single',
  (contentType: string, options?: QueryOptions) =>
    generateContentQuery('single', contentType, options),
);

/**
 * Generates a complete GraphQL query for fetching multiple items.
 * All items must have the same content type.
 *
 * @param contentType - The key of the content type to query.
 * @param options - Query metadata options controlling fragment and DAM behavior.
 * @returns A string representing the GraphQL query.
 */
export const createMultipleContentQuery = withQueryCaching(
  'multiple',
  (contentType: string, options?: QueryOptions) =>
    generateContentQuery('multiple', contentType, options),
);
