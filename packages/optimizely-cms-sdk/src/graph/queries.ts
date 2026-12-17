import {
  type FilterShape,
  type VariationMode,
  LOCALE_CLAUSE,
  getFilterVarDecls,
  getFilterWhereClause,
  getVariationVarDecls,
  getVariationClause,
} from './filters.js';
import { isFormContentType } from '../model/formContentTypes.js';
import { getCachedContentTypes } from '../util/queryUtils.js';
import { isRecord } from '../util/general.js';
import type { PreviewContext } from '../infer.js';

// METADATA QUERY

/**
 * Content type and DAM detection, plus an optional probe for whether this page
 * contains a form.
 *
 * Form fragments are large, so they are only fetched for pages that actually
 * have one. The probe is skipped with `@include` rather than living in a second
 * query, so the two cannot drift apart, and the query text stays identical
 * whether or not forms apply — one stored query template instead of two.
 *
 * `composition.nodes.type` matches top-level sections, where a form container
 * always sits, and is an ordinary string field — so the probe is valid whether
 * or not Optimizely Forms is enabled on the instance.
 */
const METADATA_QUERY_BODY = `{
    item {
      _metadata {
        types
        variation
      }
    }
  }
  # Check if "cmp_Asset" type exists which indicates that DAM is enabled
  damAssetType: __type(name: "cmp_Asset") {
    __typename
  }
  taxonomyType: __type(name: "_Metadata") {
    fields(includeDeprecated: false) {
      name
    }
  }`;

const FORM_CONTAINER_PREDICATE = `{ composition: { nodes: { type: { eq: "OptiFormsContainerData" } } } }`;

/** Non-zero when this page has a form container as a top-level section. */
const formsProbe = (shape: FilterShape, publishedOnly: boolean): string => `
  formsOnPage: _Experience(${getFilterWhereClause(shape, publishedOnly, [FORM_CONTAINER_PREDICATE])}) @include(if: $withForms) {
    total
  }`;

const METADATA_OP_NAMES: Record<FilterShape, string> = {
  'by-key': 'GetContentMetadata',
  'by-path': 'GetContentMetadataByPath',
};

/** The content type, DAM and forms probe for one piece of content. */
export function getMetadataQuery(
  shape: FilterShape,
  {
    variationMode = 'none',
    withForms = false,
    publishedOnly = false,
  }: { variationMode?: VariationMode; withForms?: boolean; publishedOnly?: boolean } = {},
): string {
  const varDecls = getFilterVarDecls(shape);
  const variationVars = getVariationVarDecls(variationMode);
  const allVars = [
    varDecls,
    variationVars,
    ...(withForms ? ['$withForms: Boolean!'] : []),
  ]
    .filter(Boolean)
    .join(', ');
  const whereClause = getFilterWhereClause(shape, publishedOnly);
  const variationClause = getVariationClause(variationMode);
  const probe = withForms ? formsProbe(shape, publishedOnly) : '';
  return `
query ${METADATA_OP_NAMES[shape]}(${allVars}) {
  _Content(${whereClause}${LOCALE_CLAUSE}${variationClause}) ${METADATA_QUERY_BODY}${probe}
}
`;
}

// SECTION TYPES

/**
 * The content types that really own a `composition` field.
 *
 * Kept in its own document on purpose. Graph truncates `possibleTypes` to just
 * `_Section` when this introspection shares a query with a data field, which
 * silently produces the opposite of the intended answer.
 */
export const GET_SECTION_TYPES_QUERY = `
query GetSectionTypes {
  sectionTypes: __type(name: "_ISection") {
    possibleTypes {
      name
    }
  }
}
`;

/**
 * Whether the application registered a section of its own.
 *
 * The schema lookup only changes the outcome for such a type: a form container
 * is handled by the fallback, and everything else is not a section either way.
 */
export const hasOwnSectionTypes = (): boolean =>
  getCachedContentTypes().some(
    contentType =>
      'baseType' in contentType &&
      (contentType.baseType === '_section' ||
        ('compositionBehaviors' in contentType &&
          (contentType.compositionBehaviors?.includes('sectionEnabled') ?? false))) &&
      !isFormContentType(contentType.key),
  );

// FORMS

/** Content type key of the section Optimizely Forms uses for a form. */
export const FORM_CONTAINER_TYPE = 'OptiFormsContainerData';

/** A form container in a response, as far as it is read here. */
export type FormContainer = Record<string, unknown> & {
  _metadata: { key: string; version?: string; locale?: string };
};

const metadataOf = (value: Record<string, unknown>): Record<string, unknown> =>
  isRecord(value._metadata) ? value._metadata : {};

const metadataTypes = (value: Record<string, unknown>): unknown[] => {
  const { types } = metadataOf(value);
  return Array.isArray(types) ? types : [];
};

/** True for a form container anywhere in a response. */
const isFormContainer = (value: Record<string, unknown>): boolean =>
  value.__typename === FORM_CONTAINER_TYPE ||
  metadataTypes(value).includes(FORM_CONTAINER_TYPE);

const isUnresolvedForm = (value: Record<string, unknown>): value is FormContainer =>
  !Array.isArray(value) &&
  isFormContainer(value) &&
  !Array.isArray(value.nodes) &&
  !!metadataOf(value).key;

/**
 * Collects the form containers in a response whose steps did not arrive.
 *
 * Graph resolves a section's `composition` only when that section is the
 * content being asked for. Reached through a content area the field comes back
 * empty, so `liftSectionNodes` finds nothing to lift and the container is left
 * with no `nodes` at all — which is what tells the two cases apart. A form that
 * genuinely has no steps still gets `nodes: []` and is not collected here.
 */
export function findUnresolvedForms(
  value: unknown,
  seen = new Set<unknown>(),
): FormContainer[] {
  if (!isRecord(value) || seen.has(value)) return [];
  seen.add(value);

  const nested = Object.values(value).flatMap(entry => findUnresolvedForms(entry, seen));
  return isUnresolvedForm(value) ? [value, ...nested] : nested;
}

// LINKS AND ITEMS QUERIES

const LINKS_BODY = (linkType: 'PATH' | 'ITEMS', pageArgs = '', pageFields = '') => `{
    item {
      _id
      _metadata {
        ...on InstanceMetadata {
          path
        }
      }
      _link(type: ${linkType}) {
        _Page(locale: $locale${pageArgs}) {${pageFields}
          items {
            _metadata {
              key
              sortOrder
              displayName
              published
              locale
              types
              url {
                base
                hierarchical
                default
              }
            }
          }
        }
      }
    }
  }`;

/** The ancestors of one piece of content. */
export function getLinksQuery(
  opName: string,
  shape: FilterShape,
  publishedOnly = false,
): string {
  const allVars = getFilterVarDecls(shape);
  const whereClause = getFilterWhereClause(shape, publishedOnly);
  return `
query ${opName}(${allVars}) {
  _Content(${whereClause}${LOCALE_CLAUSE}) ${LINKS_BODY('PATH')}
}`;
}

/** One page of the children of one piece of content, sized by the `$limit` and `$skip` variables. */
export function getItemsQuery(
  opName: string,
  shape: FilterShape,
  {
    publishedOnly = false,
    orderByClause,
  }: { publishedOnly?: boolean; orderByClause: string },
): string {
  const allVars = `${getFilterVarDecls(shape)}, $limit: Int, $skip: Int`;
  const whereClause = getFilterWhereClause(shape, publishedOnly);
  const pageArgs = `, orderBy: ${orderByClause}, limit: $limit, skip: $skip`;
  const pageFields = '\n          total';
  return `
query ${opName}(${allVars}) {
  _Content(${whereClause}${LOCALE_CLAUSE}) ${LINKS_BODY('ITEMS', pageArgs, pageFields)}
}`;
}

export type GetLinksResponse = {
  _Content: {
    item: {
      _id: string | null;
      _metadata: {
        path?: string[];
      };
      _link: {
        _Page: {
          /** Selected by the items query only. */
          total?: number;
          items: Array<{
            _metadata?: {
              key: string;
              sortOrder?: number;
              displayName?: string;
              published?: string;
              locale?: string;
              types: string[];
              url?: {
                base?: string;
                hierarchical?: string;
                default?: string;
              };
            };
          }>;
        };
      };
    };
  };
};

// RESPONSE TRANSFORMS

/**
 * Removes GraphQL alias prefixes from object keys in the response data.
 *
 * For objects with a `__typename` property, removes the `{typename}__` prefix
 * from all field names (e.g., `ContentType__p1` becomes `p1`).
 * This reverses the aliasing applied in query generation to prevent field
 * name collisions in GraphQL fragments.
 *
 * Traverses all keys in an object recursively, processing arrays and nested objects.
 *
 * @param obj - The object to process (typically a GraphQL response)
 * @returns A new object with prefixes removed, or the original value for primitives
 *
 * Note: this function is exported only on this level for testing purposes.
 * It should not be exported in the user-facing API
 */
export function removeTypePrefix(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(removeTypePrefix);
  if (!isRecord(value)) return value;

  const prefixes = aliasPrefixes(value);
  return Object.fromEntries(
    Object.entries(value).map(([key, entry]) => [
      stripAliasPrefix(key, prefixes),
      removeTypePrefix(entry),
    ]),
  );
}

/** The `{type}__` prefixes an object's keys may carry, from all its types, contracts included */
function aliasPrefixes(value: Record<string, unknown>): string[] {
  if (typeof value.__typename !== 'string') return [];

  const { types } = metadataOf(value);
  const typeNames = Array.isArray(types) ? types : [value.__typename];
  return typeNames.map(typeName => `${String(typeName)}__`);
}

const stripAliasPrefix = (key: string, prefixes: string[]): string => {
  const prefix = key.includes('__') ? prefixes.find(it => key.startsWith(it)) : undefined;
  return prefix ? key.slice(prefix.length) : key;
};

/**
 * Puts a section's child nodes where the renderer looks for them.
 *
 * Inside an experience, a section's children arrive as `content.nodes`. On
 * their own (e.g. previewing a shared block, or a section within a form),
 * they arrive as `composition.nodes` instead, though `InferSection` expects
 * `nodes` either way. An experience also has a `composition`, so we only lift
 * when the root node is itself a section.
 */
export function liftSectionNodes(item: unknown): unknown {
  if (!isRecord(item) || Array.isArray(item.nodes)) return item;

  const { composition } = item;
  if (
    !isRecord(composition) ||
    composition.nodeType !== 'section' ||
    !Array.isArray(composition.nodes)
  ) {
    return item;
  }

  return { ...item, nodes: composition.nodes };
}

/** Copies a response, adding a `__context` property next to each `__typename` property */
export function decorateWithContext(value: unknown, context: PreviewContext): unknown {
  if (Array.isArray(value)) {
    return value.map(entry => decorateWithContext(entry, context));
  }
  if (!isRecord(value)) return value;

  const decorated = Object.fromEntries(
    Object.entries(value).map(([key, entry]) => [
      key,
      decorateWithContext(entry, context),
    ]),
  );
  return '__typename' in value ? { ...decorated, __context: { ...context } } : decorated;
}
