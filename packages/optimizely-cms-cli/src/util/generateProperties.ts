import { isCircular, type CircularDependencyMap } from './dependency.js';
import type { ManifestContentType } from './manifest.js';

type PropertyContext = { currentKey: string; circularMap?: CircularDependencyMap };

const PROPERTIES_THAT_CAN_HOLD_IMPORTS = [
  'contentType',
  'allowedTypes',
  'restrictedTypes',
  'extends',
];

// IMPORT MARKERS

/** Whether a type reference names a generated type rather than a built-in one (`_page`, `_self`, …) */
export const isImportable = (value: string): boolean => !value.startsWith('_');

/** Marks a type reference as an import, unless importing it would be circular */
export const markForImport = (
  item: string,
  from: string,
  circularMap?: CircularDependencyMap,
): string => (isCircular(from, item, circularMap) ? item : `<|${item}|>`);

const markIfImportable = (
  value: unknown,
  { currentKey, circularMap }: PropertyContext,
) =>
  typeof value === 'string' && isImportable(value) ?
    markForImport(value, currentKey, circularMap)
  : value;

const addImports = (prop: string, value: unknown, context: PropertyContext): unknown => {
  if (!PROPERTIES_THAT_CAN_HOLD_IMPORTS.includes(prop)) return value;

  return Array.isArray(value) ?
      value.map(it => markIfImportable(it, context))
    : markIfImportable(value, context);
};

// DEFAULT VALUES

const isEmptyArray = (value: unknown): boolean =>
  Array.isArray(value) && value.length === 0;

const hasItems = (value: unknown): boolean => Array.isArray(value) && value.length > 0;

/**
 * The CMS API pads every `content`/`contentReference` property with `allowedTypes` and
 * `restrictedTypes`, empty or not. Dropping an empty one is only safe while something else
 * still declares a constraint, otherwise the generated code fails to typecheck against
 * `ContentBlock`/`ContentReferenceBlock`, which require at least one. A fully unconstrained
 * property therefore keeps `allowedTypes: []` as the anchor, and `config push` reports it.
 */
const isRedundantEmptyAllowedTypes = (
  value: unknown,
  parent: Record<string, unknown>,
): boolean =>
  isEmptyArray(value) &&
  (Boolean(parent.contentType) || hasItems(parent.restrictedTypes));

const isRedundantEmptyRestrictedTypes = (
  value: unknown,
  parent: Record<string, unknown>,
): boolean =>
  isEmptyArray(value) &&
  (Boolean(parent.contentType) || Array.isArray(parent.allowedTypes));

const SKIP_PROPERTY_CONDITIONS: Record<
  string,
  (value: unknown, parent: Record<string, unknown>) => boolean
> = {
  isLocalized: value => value === false,
  isRequired: value => value === false,
  sortOrder: value => value === 0,
  displayMode: value => value === 'available',
  mayContainTypes: isEmptyArray,
  extends: isEmptyArray,
  allowedTypes: isRedundantEmptyAllowedTypes,
  restrictedTypes: isRedundantEmptyRestrictedTypes,
  contentType: value => value === undefined,
  nodeType: value => value === undefined,
  baseType: value => value === undefined,
};

const showProperty = (
  prop: string,
  value: unknown,
  parent: Record<string, unknown>,
): boolean =>
  prop in SKIP_PROPERTY_CONDITIONS ?
    !SKIP_PROPERTY_CONDITIONS[prop](value, parent)
  : true;

// OBJECT TRANSFORMATION

const isObject = (item: unknown): item is Record<string, unknown> =>
  typeof item === 'object' && item !== null && !Array.isArray(item);

const remakeObject = (
  item: Record<string, unknown>,
  context: PropertyContext,
): Record<string, unknown> =>
  Object.entries(item)
    .filter(([key, value]) => showProperty(key, value, item))
    .reduce((acc, [key, value]) => {
      const newValue =
        isObject(value) ? remakeObject(value, context) : addImports(key, value, context);
      return { ...acc, [key]: newValue };
    }, {});

/** Converts a content type's properties to generator input: defaults dropped and type references marked for import */
export const generateProperties = (
  content: ManifestContentType,
  circularMap?: CircularDependencyMap,
): Record<string, unknown> | undefined => {
  if (!content.properties || Object.keys(content.properties).length === 0) {
    return undefined;
  }
  return remakeObject(content.properties, { currentKey: content.key, circularMap });
};
