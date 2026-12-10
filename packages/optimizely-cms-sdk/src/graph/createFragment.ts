import type { AnyContentType } from '../model/contentTypes.js';
import type { RegistryEntry } from '../model/contentTypeRegistry.js';
import { getContentType } from '../model/contentTypeRegistry.js';
import { isContract } from '../model/index.js';
import { isFormContentType } from '../model/formContentTypes.js';
import {
  isBaseType,
  toBaseTypeFragmentKey,
  stripSourcePrefix,
  DAM_ASSET_FRAGMENTS,
  getFixedFragments,
  getBaseTypeFragments,
} from '../util/baseTypeUtil.js';
import {
  type FragmentInfo,
  type FragmentOptions,
  type QueryContext,
  isExperienceComponent,
  createQueryContext,
  getCachedContentTypes,
  refreshCache,
} from '../util/queryUtils.js';
import { type PropertyScope, convertProperty } from '../util/convertProperty.js';
import { SemanticAttributes } from '../telemetry/index.js';
import { startFragmentSpan } from '../telemetry/spans.js';
import {
  fragmentGenerationDuration,
  fragmentGenerationCount,
  recordMetrics,
} from '../telemetry/metrics.js';
import { GraphMissingContentTypeError, GraphQueryGenerationError } from './error.js';

// TYPE DEFINITIONS

/**
 * Result of fragment generation containing both the fragment strings and metadata.
 */
type FragmentResult = {
  fragments: string[];
  includesDamAssetsFragments: boolean;
};

/** Options for {@link createFragment}. */
export type CreateFragmentOptions = FragmentOptions & {
  /** Fragment names already on the stack. */
  visited?: Set<string>;
  /** Suffix for the fragment name. */
  suffix?: string;
  /**
   * Settings fixed for the whole query. Passed through recursion unchanged, so
   * every fragment in the document agrees.
   */
  ctx?: QueryContext;
};

// EXPERIENCE FRAGMENTS

function buildFragmentsForKeys(
  keys: string[],
  visited: Set<string>,
  ctx: QueryContext,
): FragmentResult {
  const results = keys
    .filter(key => !visited.has(key))
    .map(key =>
      createFragment(key, {
        visited,
        ctx,
        includeBaseFragments: true,
        insideComposition: true,
      }),
    );

  return {
    fragments: results.flatMap(result => result.fragments),
    includesDamAssetsFragments: results.some(result => result.includesDamAssetsFragments),
  };
}

const buildInterfaceFragment = (typeName: string, keys: string[]): string =>
  `fragment ${typeName} on ${typeName} { __typename ${keys.map(key => `...${key}`).join(' ')} }`;

function createExperienceFragments(
  visited: Set<string>,
  ctx: QueryContext,
  { includeExperienceFragment = true } = {},
): FragmentResult {
  const experienceNodeKeys = getCachedContentTypes()
    .filter(isExperienceComponent)
    // `initForms` registers form types globally. Only include when forms are enabled.
    .filter(contentType => ctx.formsEnabled || !isFormContentType(contentType.key))
    .map(contentType => contentType.key);

  const experienceResult = buildFragmentsForKeys(experienceNodeKeys, visited, ctx);
  return {
    fragments: [
      ...getFixedFragments(
        ctx.formsEnabled,
        includeExperienceFragment,
        ctx.compositionDepth,
      ),
      ...experienceResult.fragments,
      buildInterfaceFragment('_IComponent', experienceNodeKeys),
    ],
    includesDamAssetsFragments: experienceResult.includesDamAssetsFragments,
  };
}

/**
 * True for content types that hold a composition of their own.
 *
 * `composition` comes from Graph's `_ISection` interface. Declaring
 * `sectionEnabled` locally is not enough to be given it — Optimizely Forms'
 * container implements `_ISection`, while an application component with the
 * same declaration may not — so this is only a reliable answer for a type the
 * caller already knows Graph treats as a section.
 */
function holdsComposition(contentType: RegistryEntry): boolean {
  if (!('baseType' in contentType)) return false;
  if (contentType.baseType === '_section') return true;

  if (!('compositionBehaviors' in contentType)) return false;
  const behaviors = contentType.compositionBehaviors;
  return Array.isArray(behaviors) && behaviors.includes('sectionEnabled');
}

// VALIDATION

const validateContentTypeName = (contentTypeName: string, visited: Set<string>): void => {
  if (!contentTypeName || contentTypeName === 'undefined' || contentTypeName === '*') {
    throw new GraphQueryGenerationError({
      contentType: contentTypeName,
      parentContentType: visited.values().next().value,
    });
  }
};

// FRAGMENT PROCESSING

function processUserTypeProperties(
  contentType: AnyContentType,
  scope: PropertyScope,
): FragmentInfo {
  const results = Object.entries(contentType.properties ?? {})
    .filter(([, property]) => property.indexingType !== 'disabled')
    .map(([propertyKey, property]) => convertProperty(propertyKey, property, scope));

  return {
    fields: results.flatMap(result => result.fields),
    extraFragments: results.flatMap(result => result.extraFragments),
    includesDamAssetsFragments: results.some(result => result.includesDamAssetsFragments),
  };
}

/** The base type fields and fragments of a user type, unless it is namespaced or opts out */
function userTypeBaseFragments(
  contentType: RegistryEntry,
  contentTypeName: string,
  { includeBaseFragments, ctx }: { includeBaseFragments: boolean; ctx: QueryContext },
): { fields: string[]; extraFragments: string[] } {
  // Namespaced external types don't implement _IContent — skip CMS base/content fragments.
  const isNamespaced = stripSourcePrefix(contentTypeName) !== contentTypeName;
  if (!includeBaseFragments || isNamespaced) return { fields: [], extraFragments: [] };

  const baseType =
    'baseType' in contentType ? (contentType as AnyContentType).baseType : undefined;
  return getBaseTypeFragments(baseType ?? '', contentTypeName, ctx.taxonomyEnabled);
}

/**
 * The composition a user type selects: an experience's, or a standalone section's.
 * Sections fetch their own composition unless nested in one already, and only
 * when the field is known to exist: from the caller's schema list if available,
 * otherwise only for the forms container, which is known to have it.
 */
function compositionFragments(
  contentType: RegistryEntry,
  scope: PropertyScope,
  insideComposition: boolean,
): FragmentInfo {
  const { rootName: contentTypeName, visited, ctx } = scope;
  const isExperience =
    'baseType' in contentType && contentType.baseType === '_experience';
  const canBeAsked =
    ctx.sectionTypes ?
      ctx.sectionTypes.has(stripSourcePrefix(contentTypeName))
    : isFormContentType(contentTypeName);
  const isStandaloneSection =
    canBeAsked && !insideComposition && !isExperience && holdsComposition(contentType);

  if (!isExperience && !isStandaloneSection) {
    return { fields: [], extraFragments: [], includesDamAssetsFragments: false };
  }

  const experienceResult = createExperienceFragments(visited, ctx, {
    includeExperienceFragment: isExperience,
  });

  // `_IExperience` is an interface a section does not implement, so the
  // section reads the field directly instead of spreading the fragment.
  return {
    fields: [isExperience ? '..._IExperience' : 'composition { ...ICompositionNode }'],
    extraFragments: experienceResult.fragments,
    includesDamAssetsFragments: experienceResult.includesDamAssetsFragments,
  };
}

function userTypeFragmentInfo(
  contentType: RegistryEntry,
  scope: PropertyScope,
  { includeBaseFragments = true, insideComposition = false }: FragmentOptions,
): FragmentInfo {
  // Properties first: they add to `visited`, which the composition fragments read.
  const properties = processUserTypeProperties(contentType as AnyContentType, scope);
  const base = userTypeBaseFragments(contentType, scope.rootName, {
    includeBaseFragments,
    ctx: scope.ctx,
  });
  const composition = compositionFragments(contentType, scope, insideComposition);

  return {
    fields: ['__typename', ...properties.fields, ...base.fields, ...composition.fields],
    extraFragments: [
      ...base.extraFragments,
      ...properties.extraFragments,
      ...composition.extraFragments,
    ],
    includesDamAssetsFragments:
      properties.includesDamAssetsFragments || composition.includesDamAssetsFragments,
  };
}

function baseTypeFragmentInfo(contentTypeName: string, ctx: QueryContext): FragmentInfo {
  const { fields, extraFragments } = getBaseTypeFragments(
    contentTypeName,
    undefined,
    ctx.taxonomyEnabled,
  );
  return {
    fields: ['__typename', ...fields],
    extraFragments,
    includesDamAssetsFragments: false,
  };
}

function getParsedFragmentName(
  contentTypeName: string,
  fragmentName: string,
  contentType: RegistryEntry | undefined,
): string {
  if (isBaseType(contentTypeName)) return toBaseTypeFragmentKey(contentTypeName);
  // Namespaced external types (graph:, globalcontract:) resolve to the real Graph type, never the
  // fragment-name `Property` suffix (Graph only generates `<X>Property` types for local components).
  const bare = stripSourcePrefix(contentTypeName);
  const onType = bare !== contentTypeName ? bare : fragmentName;
  if (contentType && isContract(contentType)) {
    return onType.startsWith('_') ? `_I${onType.slice(1)}` : `I${onType}`;
  }
  return onType;
}

function assembleFragment(
  names: { contentTypeName: string; fragmentName: string },
  contentType: RegistryEntry | undefined,
  { fields, extraFragments, includesDamAssetsFragments }: FragmentInfo,
): FragmentResult {
  const { contentTypeName, fragmentName } = names;
  const parsedFragmentName = getParsedFragmentName(
    contentTypeName,
    fragmentName,
    contentType,
  );

  const allFragments =
    includesDamAssetsFragments ?
      [...DAM_ASSET_FRAGMENTS, ...extraFragments]
    : extraFragments;
  const uniqueFields = [...new Set(fields)].join(' ');
  const uniqueFragments = [...new Set(allFragments)];

  return {
    fragments: [
      ...uniqueFragments,
      `fragment ${fragmentName} on ${parsedFragmentName} { ${uniqueFields} }`,
    ],
    includesDamAssetsFragments,
  };
}

// FRAGMENT GENERATION

/** The registered type a fragment is built from, or `undefined` for a base type. */
function resolveFragmentType(contentTypeName: string): RegistryEntry | undefined {
  if (isBaseType(contentTypeName)) return undefined;

  const contentType = getContentType(contentTypeName);
  if (!contentType) throw new GraphMissingContentTypeError(contentTypeName);
  return contentType;
}

/**
 * Builds a GraphQL fragment for the requested content-type **and** returns every nested fragment it depends on.
 * @param contentTypeName Name/key of the content-type to expand.
 * @param options Generation state and the settings that may differ between one fragment and the next.
 * @returns Fragment result containing fragments array and DAM flag.
 */
export function createFragment(
  contentTypeName: string,
  {
    visited = new Set(),
    suffix = '',
    ctx = createQueryContext(),
    ...options
  }: CreateFragmentOptions = {},
): FragmentResult {
  validateContentTypeName(contentTypeName, visited);

  const { damEnabled, maxThreshold } = ctx;
  const fragmentName = `${stripSourcePrefix(contentTypeName)}${suffix}`;

  if (visited.has(fragmentName)) {
    return { fragments: [], includesDamAssetsFragments: false };
  }

  if (visited.size === 0) refreshCache();
  visited.add(fragmentName);

  // Create telemetry span only at root level (not for recursive calls)
  const isRootCall = visited.size === 1;
  const span =
    isRootCall ?
      startFragmentSpan(contentTypeName, {
        damEnabled,
        threshold: maxThreshold,
        suffix,
      })
    : undefined;
  const startTime = isRootCall ? performance.now() : 0;

  const contentType = resolveFragmentType(contentTypeName);
  const info =
    contentType ?
      userTypeFragmentInfo(
        contentType,
        { rootName: contentTypeName, suffix, visited, ctx },
        options,
      )
    : baseTypeFragmentInfo(contentTypeName, ctx);
  const result = assembleFragment({ contentTypeName, fragmentName }, contentType, info);

  if (span) {
    span.setAttribute(SemanticAttributes.OPTI_FRAGMENT_COUNT, result.fragments.length);

    recordMetrics(fragmentGenerationDuration, fragmentGenerationCount, startTime, {
      [SemanticAttributes.OPTI_CONTENT_TYPE]: contentTypeName,
      [SemanticAttributes.OPTI_DAM_ENABLED]: damEnabled,
      [SemanticAttributes.OPTI_FRAGMENT_THRESHOLD]: maxThreshold,
    });

    span.end();
  }

  return result;
}
