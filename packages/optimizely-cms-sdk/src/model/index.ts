import type { BuildConfig } from './buildConfig.js';
import type {
  AnyContentType,
  AnyContract,
  ContentType,
  Contract,
  PropertiesRecord,
  SuppliedContractValues,
} from './contentTypes.js';
import type { DisplayTemplate, DisplayTemplateVariant } from './displayTemplates.js';
import { getAllContentTypes } from './contentTypeRegistry.js';

function getMergedProps(options: AnyContentType): PropertiesRecord | undefined {
  if (!options.extends && !options.properties) return undefined;

  const contracts = Array.isArray(options.extends) ? options.extends : [options.extends];
  const mergedContractsProps = contracts.reduce(
    (acc, contract) => (contract?.properties ? { ...acc, ...contract.properties } : acc),
    {},
  );
  const props = options.properties;
  const merged = { ...mergedContractsProps, ...props };

  if (Object.keys(merged).length) return merged as PropertiesRecord;
  return undefined;
}

/** Defines a Optimizely CMS content type */
export function contentType<T extends AnyContentType>(options: T): ContentType<T> {
  const properties = getMergedProps(options);
  return {
    ...options,
    ...(properties ? { properties } : {}),
    __type: 'contentType',
  } as unknown as ContentType<T>;
}

/**
 * Defines an Optimizely CMS contract.
 *
 * @param options - The contract definition
 * @param options.key - Unique identifier for the contract
 * @param options.displayName - Human-readable name shown in the CMS UI
 * @param options.properties - Property definitions that will be inherited by extending content types
 * @returns A contract object
 *
 * @example
 * ```typescript
 * const SEOContract = contract({
 *   key: 'seo',
 *   displayName: 'SEO Properties',
 *   properties: {
 *     metaTitle: { type: 'string' },
 *     metaDescription: { type: 'string' },
 *   }
 * });
 *
 * // Content types can extend this contract
 * const ArticleContentType = contentType({
 *   key: 'article',
 *   displayName: 'Article',
 *   baseType: '_page',
 *   extends: SEOContract,
 *   properties: {
 *     title: { type: 'string' },
 *     body: { type: 'richText' }
 *   }
 * });
 * ```
 */
// `= {}` avoids falling back to `PropertiesRecord`'s index signature, which
// would swallow other properties once merged
export const contract = <TProperties extends PropertiesRecord = {}>(
  options: SuppliedContractValues<TProperties>,
): Contract<TProperties> => ({ ...options, __type: 'contract', isContract: true });

/** Defines a Optimizely CMS display template */
export const displayTemplate = <T extends DisplayTemplateVariant>(
  options: T,
): DisplayTemplate<T> => ({ ...options, __type: 'displayTemplate' });

/** Defines a Optimizely CMS build configuration */
export const buildConfig = <T extends BuildConfig>(
  options: T,
): T & { __type: 'buildConfig' } => ({ ...options, __type: 'buildConfig' });

const hasType = (obj: unknown, type: string): boolean =>
  typeof obj === 'object' &&
  obj !== null &&
  '__type' in obj &&
  obj.__type === type &&
  'key' in obj;

/**
 * Checks if `obj` is a content type.
 */
export const isContentType = (obj: unknown): obj is AnyContentType =>
  hasType(obj, 'contentType');

/**
 * Checks if `obj` is a contract.
 */
export const isContract = (obj: unknown): obj is AnyContract => hasType(obj, 'contract');

/**
 * Checks if `obj` is a display template.
 */
export const isDisplayTemplate = (obj: unknown): obj is DisplayTemplate =>
  hasType(obj, 'displayTemplate');

/**
 * Finds all content types that extend a given contract.
 *
 * @param contract - The contract to search for
 * @returns Array of content types that extend the contract
 */
export const findExtendingContentTypes = (contract: AnyContract): AnyContentType[] =>
  getAllContentTypes().filter((entry): entry is AnyContentType => {
    if (!isContentType(entry)) return false;

    const extendedContracts =
      Array.isArray(entry.extends) ? entry.extends : [entry.extends];
    return extendedContracts.some(c => c?.key === contract.key);
  });

export type {
  PropertyGroupType,
  ApplicationsType,
  ApplicationHostType,
  PropertyGroupRegistry,
} from './buildConfig.js';
export { ContentTypeRegistry, MayContainRegistry, MayContainKey } from './contentTypes.js';
export {
  init as initContentTypeRegistry,
  isContentTypeRegistered,
} from './contentTypeRegistry.js';
export { init as initDisplayTemplateRegistry } from './displayTemplateRegistry.js';

// Re-export types needed for declaration file generation
export type {
  AnyContentType,
  AnyContract,
  BaseTypes,
  ComponentContentType,
  ContentType,
  Contract,
  ExperienceContentType,
  FolderContentType,
  MediaContentType,
  MediaStringTypes,
  PageContentType,
  PermittedTypes,
  PropertiesRecord,
  SectionContentType,
  SuppliedContractValues,
} from './contentTypes.js';
