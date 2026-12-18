import type { AnyProperty } from '../model/properties.js';
import type { RegistryEntry } from '../model/contentTypeRegistry.js';
import {
  getAllContentTypes,
  getContentType,
  getRegistryVersion,
} from '../model/contentTypeRegistry.js';
import { isFormContentType } from '../model/formContentTypes.js';
import {
  DEFAULT_MAX_FRAGMENT_THRESHOLD,
  DEFAULT_EXPAND_CONTRACTS,
  DEFAULT_COMPOSITION_DEPTH,
  DEFAULT_RICH_TEXT_FORMAT,
} from '../graph/constants.js';
import { getKeyName } from './baseTypeUtil.js';
import { resolveAllowedTypes } from './allowedTypes.js';

/** Which Rich Text representation(s) a query selects. */
export type RichTextFormat = 'html' | 'json' | 'both';

// TYPE DEFINITIONS

/**
 * Settings that are fixed for a whole query.
 *
 * These must hold identically everywhere in one document. Shared fragments such
 * as `ICompositionNode` are emitted once per experience under a single global
 * name, so a value that differed between two levels of recursion would produce
 * two conflicting definitions and Graph would reject the query.
 *
 * Every field is **required** on purpose. Recursion passes this object through
 * unchanged rather than rebuilding it, and required fields mean a site that
 * rebuilds it and forgets one fails to compile instead of silently falling back
 * to a default.
 */
export type QueryContext = {
  /**
   * Enable Digital Asset Management (DAM) support for contentReference properties.
   * Auto-detected from GraphQL schema introspection.
   */
  damEnabled: boolean;
  /**
   * Maximum number of fragments allowed before throwing an error.
   * Prevents excessive GraphQL query complexity from unrestricted content types.
   */
  maxThreshold: number;
  /**
   * Enable or disable contract expansion.
   * When true, contracts are expanded to include all implementing types.
   * When false, only the contract itself is included without expansion.
   */
  expandContracts: boolean;
  /**
   * Enable Optimizely Forms support.
   * Auto-detected from GraphQL schema introspection.
   */
  formsEnabled: boolean;
  /**
   * Enable taxonomy category support in the ItemMetadata fragment.
   * Auto-detected from GraphQL schema introspection.
   */
  taxonomyEnabled: boolean;
  /**
   * Nesting depth for ordinary composition fragments. Configurable via
   * `config({ compositionDepth })`.
   */
  compositionDepth: number;
  /**
   * Optional filter to exclude content types from fragment generation.
   * Return true to include a content type, false to exclude it.
   * Useful for skipping content types that have no registered component.
   */
  typeFilter?: (contentTypeKey: string) => boolean;
  /**
   * The content types Graph reports as implementing `_ISection`, and so the
   * ones that actually have a `composition` field.
   *
   * Declaring `sectionEnabled` locally does not guarantee it — asking a type
   * without the interface for `composition` fails the whole query. Read from
   * the metadata response, which costs no extra round trip. Absent means the
   * caller could not find out, and only the forms container is assumed to
   * have the field.
   */
  sectionTypes?: ReadonlySet<string>;
  /**
   * Which Rich Text representation(s) to select: `'html'`, `'json'`, or `'both'`.
   * Configurable via `config({ richTextFormat })`.
   * @default 'json'
   */
  richTextFormat: RichTextFormat;
};

/**
 * Settings that legitimately differ between one fragment and the next.
 *
 * Kept apart from {@linkcode QueryContext} so it stays obvious which values may
 * vary per call and which may not.
 */
export type FragmentOptions = {
  /**
   * Whether to include CMS base type fragments (e.g., _IContent, _IPage) in generated fragments.
   * Set to false for component property fragments that don't need base metadata.
   * @default true
   */
  includeBaseFragments?: boolean;

  /**
   * Whether this fragment is being built for a node of a composition tree.
   *
   * Such a node already receives its children through that tree, so it must not
   * fetch its own `composition`. A section reached any other way — as the query
   * root, or through a content property — has no tree above it and does.
   *
   * Deliberately not propagated to nested calls: content referenced by a
   * composition node is still ordinary linked content.
   *
   * @default false
   */
  insideComposition?: boolean;
};

/** Fills in the defaults for the settings a caller may leave out. */
export const createQueryContext = (
  options: Partial<QueryContext> = {},
): QueryContext => ({
  damEnabled: options.damEnabled ?? false,
  maxThreshold: options.maxThreshold ?? DEFAULT_MAX_FRAGMENT_THRESHOLD,
  expandContracts: options.expandContracts ?? DEFAULT_EXPAND_CONTRACTS,
  formsEnabled: options.formsEnabled ?? false,
  taxonomyEnabled: options.taxonomyEnabled ?? false,
  compositionDepth: options.compositionDepth ?? DEFAULT_COMPOSITION_DEPTH,
  typeFilter: options.typeFilter,
  sectionTypes: options.sectionTypes,
  richTextFormat: options.richTextFormat ?? DEFAULT_RICH_TEXT_FORMAT,
});

export type FragmentInfo = {
  fields: string[];
  extraFragments: string[];
  includesDamAssetsFragments: boolean;
};

// CACHING

let allContentTypes: RegistryEntry[] = [];
let cachedVersion = -1;

/**
 * Retrieves cached content type definitions.
 *
 * Keyed on the registry version rather than on the cache being empty: the
 * registry can be added to (by `initForms`) or replaced (by
 * `initContentTypeRegistry`) after the first query has already been generated.
 */
export const getCachedContentTypes = (): RegistryEntry[] => {
  if (cachedVersion !== getRegistryVersion()) refreshCache();
  return allContentTypes;
};

/**
 * Refreshes the cached content type definitions.
 */
export const refreshCache = (): void => {
  allContentTypes = getAllContentTypes();
  cachedVersion = getRegistryVersion();
};

// CONTENT TYPE UTILITIES

/**
 * Checks if a content type is an experience component.
 */
export const isExperienceComponent = (contentType: RegistryEntry): boolean =>
  'baseType' in contentType &&
  ((contentType.baseType === '_component' &&
    'compositionBehaviors' in contentType &&
    (contentType.compositionBehaviors?.length ?? 0) > 0) ||
    (contentType.baseType === '_section' && contentType.properties !== undefined));

/**
 * True when a content type can hold an Optimizely Forms container in one of its
 * content properties.
 *
 * The `formsOnPage` probe only finds forms placed in an experience's
 * composition. A form dropped into a content area of an ordinary page is an
 * ordinary reference, and `_ContentWhereInput` exposes no field to filter on it,
 * so the content model is consulted instead. This errs towards enabling forms:
 * a page type that *permits* a form pays for the fragments even when the
 * particular page has none.
 */
export const contentTypeCanHoldForms = (contentTypeName: string): boolean => {
  const cached = getCachedContentTypes();
  const seen = new Set<string>();

  const propertyHoldsForm = (property: AnyProperty | undefined): boolean => {
    if (!property) return false;
    if (property.type === 'array') return propertyHoldsForm(property.items);
    if (property.type !== 'content') return false;

    return resolveAllowedTypes(property, { cached }).some(entry => {
      const key = getKeyName(entry);
      return isFormContentType(key) || walk(key);
    });
  };

  function walk(contentTypeKey: string): boolean {
    if (seen.has(contentTypeKey)) return false;
    seen.add(contentTypeKey);

    const contentType = getContentType(contentTypeKey);
    if (!contentType || !('properties' in contentType)) return false;

    return Object.values(contentType.properties ?? {}).some(property =>
      propertyHoldsForm(property as AnyProperty),
    );
  }

  return walk(contentTypeName);
};

/** Whether content of a type needs forms fragments: it is a form container, or can hold one. */
export const contentTypeNeedsForms = (contentTypeName: string): boolean =>
  isFormContentType(contentTypeName) || contentTypeCanHoldForms(contentTypeName);
