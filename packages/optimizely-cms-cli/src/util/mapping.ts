import type { ManifestContentType, ManifestProperty } from './manifest.js';
import { extractKeyName } from '../service/utils.js';
import { OptimizelyCliError } from '../service/error.js';
import { isKeyInvalid } from './validate.js';
import type { ContentTypes } from '@optimizely/cms-sdk';

type PropertyObject = Record<string, unknown>;

type TypeListName = 'allowedTypes' | 'restrictedTypes';

type MayContainTypesInput = { key: string; baseType?: string; mayContainTypes?: unknown };

const CONTAINER_BASE_TYPES = ['_page', '_experience', '_folder', '_component'];

const BUILTIN_TYPES = new Set(['BlankExperience', 'BlankSection']);

// HELPERS

const isObject = (value: unknown): value is PropertyObject =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const isContentProperty = (property: PropertyObject): boolean =>
  property.type === 'content' || property.type === 'contentReference';

const hasItems = (value: unknown): boolean => Array.isArray(value) && value.length > 0;

const shouldValidateKey = (key: string): boolean => key !== '*' && !key.startsWith('_');

const omitKey = (object: PropertyObject, name: string): PropertyObject =>
  Object.fromEntries(Object.entries(object).filter(([key]) => key !== name));

// Type references (`contentType`) become the referenced type's key
function withContentTypeKey(property: PropertyObject): PropertyObject {
  const { contentType } = property;

  return isObject(contentType) && 'key' in contentType ?
      { ...property, contentType: contentType.key }
    : property;
}

// PROPERTY TRANSFORMATION

const handleComponentType = (property: PropertyObject): PropertyObject =>
  property.type === 'component' ? withContentTypeKey(property) : property;

function handleArrayType(property: PropertyObject): PropertyObject {
  const { items } = property;

  if (property.type !== 'array' || !isObject(items)) return property;
  if (items.type === 'link') return { ...property, format: 'LinkCollection' };
  if (items.type === 'component' || items.type === 'contentReference') {
    return { ...property, items: withContentTypeKey(items) };
  }

  return property;
}

const handleContentReferenceType = (property: PropertyObject): PropertyObject =>
  property.type === 'contentReference' ? withContentTypeKey(property) : property;

// `*` (any type) is dropped, and so is a list that ends up empty
function mapTypeList(
  property: PropertyObject,
  { name, parentKey }: { name: TypeListName; parentKey: string },
): PropertyObject {
  const types = property[name];

  if (!Array.isArray(types)) return property;

  // Until mapped, the lists hold the SDK's type references
  const keys = (types as ContentTypes.PermittedTypes[])
    .map(it => extractKeyName(it, parentKey))
    .filter(key => key !== '*');

  return keys.length > 0 ? { ...property, [name]: keys } : omitKey(property, name);
}

function mapAllowedRestrictedTypes(
  property: PropertyObject,
  parentKey: string,
): PropertyObject {
  const withItems =
    property.type === 'array' && isObject(property.items) ?
      { ...property, items: mapAllowedRestrictedTypes(property.items, parentKey) }
    : property;

  if (!isContentProperty(withItems)) return withItems;

  return mapTypeList(mapTypeList(withItems, { name: 'allowedTypes', parentKey }), {
    name: 'restrictedTypes',
    parentKey,
  });
}

const transformProperty = (property: PropertyObject, parentKey: string): PropertyObject =>
  mapAllowedRestrictedTypes(
    handleContentReferenceType(handleArrayType(handleComponentType(property))),
    parentKey,
  );

/**
 * Transforms SDK property definitions into the API format: type references become keys.
 */
export const transformProperties = (
  properties: Record<string, object>,
  parentKey: string,
): Record<string, ManifestProperty> =>
  // The transformation reshapes each SDK property into its API counterpart
  Object.fromEntries(
    Object.entries(properties).map(([key, value]) => [
      key,
      transformProperty(value as PropertyObject, parentKey),
    ]),
  ) as Record<string, ManifestProperty>;

// VALIDATION

/**
 * Normalizes the `mayContainTypes` field of a content type: entries become keys, and
 * container types without the field may contain any type.
 */
export function normalizeMayContainTypes<T extends MayContainTypesInput>(
  contentType: T,
  allowedKeys?: Set<string>,
): Omit<T, 'mayContainTypes'> & { mayContainTypes?: string[] } {
  const { mayContainTypes, ...rest } = contentType;

  if (!Array.isArray(mayContainTypes)) {
    return CONTAINER_BASE_TYPES.includes(contentType.baseType ?? '') ?
        { ...rest, mayContainTypes: ['*'] }
      : rest;
  }

  const normalized = (mayContainTypes as ContentTypes.PermittedTypes[]).map(entry =>
    extractKeyName(entry, contentType.key),
  );
  const duplicates = normalized.filter((it, index) => normalized.indexOf(it) !== index);
  const invalid = normalized.filter(
    it => shouldValidateKey(it) && allowedKeys !== undefined && !allowedKeys.has(it),
  );

  if (duplicates.length > 0) {
    throw new OptimizelyCliError(
      `❌ [optimizely-cms-cli] Duplicate entries in mayContainTypes for content type "${contentType.key}": ${duplicates.join(', ')}`,
    );
  }

  if (invalid.length > 0) {
    throw new OptimizelyCliError(
      `❌ [optimizely-cms-cli] Invalid mayContainTypes for content type "${contentType.key}". Unknown content types: ${invalid.join(', ')}`,
    );
  }

  return { ...rest, mayContainTypes: normalized };
}

/**
 * Throws an error if the key is invalid.
 */
export const validateContentTypeKey = (key: string): void => {
  if (isKeyInvalid(key)) {
    throw new OptimizelyCliError(
      `❌ [optimizely-cms-cli] Invalid content type key: "${key}". Keys must be alphanumeric and cannot start with a special character or number.`,
    );
  }
};

const hasTypeConstraints = (property: PropertyObject): boolean =>
  hasItems(property.allowedTypes) || hasItems(property.restrictedTypes);

function findConstraintError(
  target: PropertyObject,
  location: string,
): string | undefined {
  const isContentReference = target.type === 'contentReference';
  const hasConstraints = hasTypeConstraints(target);
  const emptyLists = ['allowedTypes', 'restrictedTypes'].filter(
    name => Array.isArray(target[name]) && !hasItems(target[name]),
  );

  // CMS silently drops `contentType` on content properties, leaving them unrestricted
  if (!isContentReference && target.contentType) {
    return (
      `${location}: unsupported type constraint. ` +
      `"contentType" is only supported on contentReference properties, use "allowedTypes" or "restrictedTypes" instead.`
    );
  }
  // empty lists dropped only when unconstrained otherwise
  if (emptyLists.length > 0 && !hasConstraints) {
    return (
      `${location}: empty type constraints. ` +
      `${emptyLists.map(name => `"${name}"`).join(' and ')} must list at least one content type, or be removed.`
    );
  }
  if (target.contentType && hasConstraints) {
    return (
      `${location}: conflicting type constraints. ` +
      `"contentType" cannot be combined with "allowedTypes" or "restrictedTypes", declare only one of them.`
    );
  }
  if (!target.contentType && !hasConstraints) {
    return (
      `${location}: missing type constraints. ` +
      `Declare ${isContentReference ? '"contentType", or ' : ''}"allowedTypes"/"restrictedTypes", to define which content types are permitted.`
    );
  }

  return undefined;
}

/**
 * Validates `content` and `contentReference` properties (including array items).
 *
 * Every such property must declare exactly one form of type constraint: either
 * `contentType` (`contentReference` only), or a non-empty `allowedTypes`/`restrictedTypes`.
 * Declaring both is a conflict, declaring neither leaves the property unbounded and causes
 * excessive GraphQL fragment generation at runtime.
 */
export const validateContentAreaConstraints = (
  contentTypes: ContentTypes.AnyContentType[],
): { errors: string[] } => ({
  errors: contentTypes.flatMap(contentType =>
    Object.entries(contentType.properties ?? {}).flatMap(([propName, prop]) => {
      const property = prop as PropertyObject;
      // an array delegates its constraints to `items`
<<<<<<< ours
      const target = property.type === 'array' ? property.items : property;
=======
      const target: any = prop.type === 'array' ? (prop as any).items : prop;
      if (!target || !['content', 'contentReference'].includes(target.type)) continue;

      const location = `Content type "${ct.key}", property "${propName}" (${target.type})`;
      const isContentReference = target.type === 'contentReference';
      const hasConstraints = hasTypeConstraints(target);
      const emptyLists = ['allowedTypes', 'restrictedTypes'].filter(
        name => Array.isArray(target[name]) && target[name].length === 0,
      );

      for (const name of ['allowedTypes', 'restrictedTypes']) {
        if (!Array.isArray(target[name])) continue;
        const keys: string[] = target[name].map((t: any) => (typeof t === 'string' ? t : t?.key));
        const dupes = [...new Set(keys.filter((k, i) => keys.indexOf(k) !== i))];
        if (dupes.length > 0) {
          errors.push(
            `${location}: duplicate type constraints. ` +
              `"${name}" lists ${dupes.map(d => `"${d}"`).join(', ')} more than once, remove the repeated entries.`,
          );
        }
      }

      // CMS silently drops `contentType` on content properties, leaving them unrestricted
      if (!isContentReference && target.contentType) {
        errors.push(
          `${location}: unsupported type constraint. ` +
            `"contentType" is only supported on contentReference properties, use "allowedTypes" or "restrictedTypes" instead.`,
        );
      } else if (emptyLists.length > 0 && !hasConstraints) {
        // empty lists dropped only when unconstrained otherwise
        errors.push(
          `${location}: empty type constraints. ` +
            `${emptyLists.map(name => `"${name}"`).join(' and ')} must list at least one content type, or be removed.`,
        );
      } else if (target.contentType && hasConstraints) {
        errors.push(
          `${location}: conflicting type constraints. ` +
            `"contentType" cannot be combined with "allowedTypes" or "restrictedTypes", declare only one of them.`,
        );
      } else if (!target.contentType && !hasConstraints) {
        errors.push(
          `${location}: missing type constraints. ` +
            `Declare ${isContentReference ? '"contentType", or ' : ''}"allowedTypes"/"restrictedTypes", to define which content types are permitted.`,
        );
      }
    }
  }
>>>>>>> theirs

      if (!isObject(target) || !isContentProperty(target)) return [];

      const location = `Content type "${contentType.key}", property "${propName}" (${String(target.type)})`;

      return findConstraintError(target, location) ?? [];
    }),
  ),
});

/**
 * Filters out built-in content types (i.e. BlankExperience and BlankSection).
 */
export const filterOutBuiltinTypes = (
  contentTypes: ManifestContentType[],
): ManifestContentType[] =>
  contentTypes.filter(contentType => !BUILTIN_TYPES.has(contentType.key));

/**
 * Converts contract into manifest shape
 */
export const contractToManifest = ({
  key,
  displayName,
  properties,
}: ContentTypes.Contract): ManifestContentType => ({
  key,
  displayName,
  isContract: true,
  properties: properties ? transformProperties(properties, key) : undefined,
});
