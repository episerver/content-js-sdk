import type { AnyContentType, PermittedTypes } from '../model/contentTypes.js';
import { MAIN_BASE_TYPES } from '../model/contentTypes.js';
import type { RegistryEntry } from '../model/contentTypeRegistry.js';
import {
  getContentType,
  getContentTypeByBaseType,
} from '../model/contentTypeRegistry.js';
import { isContract, findExtendingContentTypes } from '../model/index.js';
import { isFormContentType } from '../model/formContentTypes.js';
import { DEFAULT_EXPAND_CONTRACTS } from '../graph/constants.js';
import { getKeyName, isBaseType } from './baseTypeUtil.js';

type AllowedEntry = PermittedTypes | AnyContentType;

/** The `allowedTypes` and `restrictedTypes` of a content property */
export type TypeConstraints = {
  allowedTypes?: AllowedEntry[];
  restrictedTypes?: PermittedTypes[];
};

// CONTRACTS

const getImplementedContracts = (contentType: AnyContentType): RegistryEntry[] => {
  if (!contentType.extends) return [];
  return Array.isArray(contentType.extends) ? contentType.extends : [contentType.extends];
};

const collectContracts = (type: RegistryEntry): string[] =>
  getImplementedContracts(type as AnyContentType)
    .filter((contract): contract is RegistryEntry => isContract(contract))
    .map(contract => contract.key);

function contractsOf(type: AllowedEntry): string[] {
  if (typeof type === 'object' && !isContract(type) && 'extends' in type) {
    return collectContracts(type);
  }
  if (isContract(type)) {
    return findExtendingContentTypes(type)
      .flatMap(collectContracts)
      .filter(contractKey => contractKey !== type.key);
  }
  return [];
}

/** The type keys to spread for a list of allowed types, and the contracts they implement */
export const collectTypesAndContracts = (
  allowed: AllowedEntry[],
  rootName: string,
): { typesToInclude: Set<string>; contractsToInclude: Set<string> } => ({
  typesToInclude: new Set(
    allowed.map(type => (getKeyName(type) === '_self' ? rootName : getKeyName(type))),
  ),
  contractsToInclude: new Set(allowed.flatMap(contractsOf)),
});

// FILTERING

const allPropertiesAreDisabled = (contentType: RegistryEntry): boolean => {
  if (!contentType?.properties) return false;
  const properties = Object.values(contentType.properties);
  return (
    properties.length > 0 &&
    properties.every(property => property?.indexingType === 'disabled')
  );
};

const buildSkipSet = (restricted: PermittedTypes[] | undefined): Set<string> =>
  new Set(
    restricted?.flatMap(type => {
      const key = getKeyName(type);
      return isBaseType(key) ?
          [key, ...getContentTypeByBaseType(key).map(contentType => contentType.key)]
        : [key];
    }) ?? [],
  );

function shouldIncludeContentType(
  contentType: AllowedEntry,
  skipSet: Set<string>,
): boolean {
  const key = getKeyName(contentType);
  if (skipSet.has(key) || (MAIN_BASE_TYPES as readonly string[]).includes(key)) {
    return false;
  }

  const contentTypeObj =
    typeof contentType === 'object' && 'key' in contentType ?
      contentType
    : getContentType(key);
  if (contentTypeObj && allPropertiesAreDisabled(contentTypeObj)) return false;

  return true;
}

// EXPANSION

const expandBaseType = (
  entry: AllowedEntry,
  shouldExpandBaseTypes: boolean,
): AllowedEntry[] =>
  shouldExpandBaseTypes && isBaseType(getKeyName(entry)) ?
    [...getContentTypeByBaseType(getKeyName(entry)), entry]
  : [entry];

function expandContract(
  entry: AllowedEntry,
  expandContracts: boolean = DEFAULT_EXPAND_CONTRACTS,
): AllowedEntry[] {
  if (typeof entry === 'object' && isContract(entry)) {
    if (!expandContracts) return [entry];
    const extendingTypes = findExtendingContentTypes(entry);
    return [entry, ...extendingTypes];
  }

  return [entry];
}

/** The content types a property's type constraints admit, with base types and contracts expanded */
export function resolveAllowedTypes(
  { allowedTypes: allowed, restrictedTypes: restricted }: TypeConstraints,
  {
    cached,
    expandContracts = DEFAULT_EXPAND_CONTRACTS,
    includeFormTypes = true,
  }: { cached: RegistryEntry[]; expandContracts?: boolean; includeFormTypes?: boolean },
): AllowedEntry[] {
  const hasWildcard = allowed?.includes('*');
  const baseline = hasWildcard || !allowed?.length ? cached : allowed;
  const skipSet = buildSkipSet(restricted);
  const shouldExpandBaseTypes = !!allowed?.length && !hasWildcard;

  // Types the content model names outright, as opposed to ones pulled in by a
  // wildcard or a base type. Asking for a form by name always wins.
  const namedKeys = new Set(
    (allowed ?? []).filter(entry => entry !== '*').map(entry => getKeyName(entry)),
  );

  const seen = new Set<string>();

  return baseline
    .flatMap(entry => expandContract(entry, expandContracts))
    .flatMap(entry => expandBaseType(entry, shouldExpandBaseTypes))
    .filter(contentType => {
      const key = getKeyName(contentType);
      if (seen.has(key)) return false;
      // A content area of `['*']` or `['_component']` would otherwise drag every
      // form type into the query on pages that have no form.
      if (!includeFormTypes && !namedKeys.has(key) && isFormContentType(key)) {
        return false;
      }
      if (!shouldIncludeContentType(contentType, skipSet)) return false;
      seen.add(key);
      return true;
    });
}
