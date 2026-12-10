import type { AnyContentType, PermittedTypes } from '../model/contentTypes.js';
import type {
  AnyProperty,
  ComponentProperty,
  ContentProperty,
  ContentReferenceProperty,
} from '../model/properties.js';
import { getContentType } from '../model/contentTypeRegistry.js';
import { createFragment } from '../graph/createFragment.js';
import {
  CONTENT_URL_FRAGMENT,
  DAM_ITEM_SPREADS,
  getKeyName,
  isBaseMediaType,
  stripSourcePrefix,
} from './baseTypeUtil.js';
import { checkTypeConstraintIssues } from './fragmentConstraintChecks.js';
import { collectTypesAndContracts, resolveAllowedTypes } from './allowedTypes.js';
import {
  type FragmentInfo,
  type QueryContext,
  type RichTextFormat,
  getCachedContentTypes,
} from './queryUtils.js';

/** Where a property is being converted: its declaring type and the state shared across one query */
export type PropertyScope = {
  rootName: string;
  suffix: string;
  visited: Set<string>;
  ctx: QueryContext;
};

type AllowedEntry = PermittedTypes | AnyContentType;

const NO_FRAGMENTS = { extraFragments: [], includesDamAssetsFragments: false };

const fieldAlias = (name: string, { rootName, suffix }: PropertyScope): string =>
  `${rootName}${suffix}__${name}:${name}`;

// TYPE SPREADS

/** The content types a `content` or `contentReference` property may hold. */
function resolvePropertyTypes(
  property: ContentProperty | ContentReferenceProperty,
  ctx: QueryContext,
): AllowedEntry[] {
  const { expandContracts, typeFilter } = ctx;
  const resolved = resolveAllowedTypes(
    {
      allowedTypes: property.contentType ? [property.contentType] : property.allowedTypes,
      restrictedTypes: property.restrictedTypes,
    },
    {
      cached: getCachedContentTypes(),
      expandContracts,
      includeFormTypes: ctx.formsEnabled,
    },
  );

  return typeFilter ? resolved.filter(type => typeFilter(getKeyName(type))) : resolved;
}

/**
 * The fragment spreads selecting every allowed type, plus their fragments.
 *
 * A spread is emitted even when it names a fragment that is still being built,
 * so a self-referencing content type produces a cyclic fragment
 * (`fragment A on A { children { ...A } }`). Optimizely Graph supports these and
 * resolves them as deep as the indexed data goes:
 * https://docs.optimizely.com/graph/docs/recursive-queries#circular-referenced-queries-cyclic-fragments
 * Generation itself still terminates, because `visited` builds each fragment once.
 */
function buildTypeSpreads(
  allowed: AllowedEntry[],
  { rootName, visited, ctx }: PropertyScope,
): { subfields: string; extraFragments: string[]; includesDamAssetsFragments: boolean } {
  const { typesToInclude, contractsToInclude } = collectTypesAndContracts(
    allowed,
    rootName,
  );
  const keys = [...typesToInclude, ...contractsToInclude];
  const results = keys.map(key =>
    createFragment(key, { visited, ctx, includeBaseFragments: true }),
  );
  const subfields = ['__typename', ...keys.map(key => `...${stripSourcePrefix(key)}`)];

  return {
    subfields: [...new Set(subfields)].join(' '),
    extraFragments: results.flatMap(result => result.fragments),
    includesDamAssetsFragments: results.some(result => result.includesDamAssetsFragments),
  };
}

// PROPERTY HANDLERS

function componentFields(
  name: string,
  property: ComponentProperty<AnyContentType>,
  scope: PropertyScope,
): FragmentInfo {
  const { key } = property.contentType;
  const fragmentName = `${stripSourcePrefix(key)}Property`;
  const result = createFragment(key, {
    visited: scope.visited,
    suffix: 'Property',
    ctx: scope.ctx,
    includeBaseFragments: false,
  });

  return {
    fields: [`${fieldAlias(name, scope)} { ...${fragmentName} }`],
    extraFragments: result.fragments,
    includesDamAssetsFragments: result.includesDamAssetsFragments,
  };
}

function contentFields(
  name: string,
  property: ContentProperty,
  scope: PropertyScope,
): FragmentInfo {
  const { subfields, extraFragments, includesDamAssetsFragments } = buildTypeSpreads(
    resolvePropertyTypes(property, scope.ctx),
    scope,
  );

  return {
    fields: [`${fieldAlias(name, scope)} { ${subfields} }`],
    extraFragments,
    includesDamAssetsFragments,
  };
}

const RICH_TEXT_SELECTION: Record<RichTextFormat, string> = {
  html: 'html',
  json: 'json',
  both: 'html, json',
};

/** True for a media content type, or for a media base type such as `_image`. */
function isMediaType(type: AllowedEntry): boolean {
  const key = getKeyName(type);
  if (isBaseMediaType(key)) return true;

  const contentType = typeof type === 'object' ? type : getContentType(key);
  return (
    !!contentType &&
    'baseType' in contentType &&
    isBaseMediaType(contentType.baseType as string)
  );
}

function contentReferenceFields(
  name: string,
  property: ContentReferenceProperty,
  scope: PropertyScope,
): FragmentInfo {
  const { damEnabled } = scope.ctx;

  // Resolves `item` for references to media, leaving other references at key and url.
  const mediaTypes = resolvePropertyTypes(property, scope.ctx).filter(isMediaType);
  const media = mediaTypes.length ? buildTypeSpreads(mediaTypes, scope) : undefined;

  const itemSpreads = [
    ...(damEnabled ? DAM_ITEM_SPREADS : []),
    ...(media ? media.subfields.split(' ') : []),
  ];
  const itemField =
    itemSpreads.length ?
      ` item { ${[...new Set(['__typename', ...itemSpreads])].join(' ')} }`
    : '';

  return {
    fields: [`${name} { key url { ...ContentUrl }${itemField} }`],
    extraFragments: [CONTENT_URL_FRAGMENT, ...(media?.extraFragments ?? [])],
    includesDamAssetsFragments: damEnabled || !!media?.includesDamAssetsFragments,
  };
}

function propertyFields(
  name: string,
  property: AnyProperty,
  scope: PropertyScope,
): FragmentInfo {
  switch (property.type) {
    case 'component':
      return componentFields(name, property, scope);
    case 'content':
      return contentFields(name, property, scope);
    case 'contentReference':
      return contentReferenceFields(name, property, scope);
    case 'array':
      return convertProperty(name, property.items, scope);
    case 'richText':
      return {
        fields: [
          `${fieldAlias(name, scope)} { ${RICH_TEXT_SELECTION[scope.ctx.richTextFormat]} }`,
        ],
        ...NO_FRAGMENTS,
      };
    case 'url':
      return {
        fields: [`${fieldAlias(name, scope)} { ...ContentUrl }`],
        extraFragments: [CONTENT_URL_FRAGMENT],
        includesDamAssetsFragments: false,
      };
    case 'link':
      return {
        fields: [`${fieldAlias(name, scope)} { text title target url { ...ContentUrl }}`],
        extraFragments: [CONTENT_URL_FRAGMENT],
        includesDamAssetsFragments: false,
      };
    case 'string':
    case 'boolean':
    case 'binary':
    case 'json':
    case 'dateTime':
    case 'integer':
    case 'float':
    // An unknown type from untyped code is selected as a scalar too
    default:
      return { fields: [fieldAlias(name, scope)], ...NO_FRAGMENTS };
  }
}

// PROPERTY CONVERSION

/**
 * Converts a property definition into GraphQL fields and fragments.
 */
export function convertProperty(
  name: string,
  property: AnyProperty,
  scope: PropertyScope,
): FragmentInfo {
  // Remove the namespace prefix (e.g. `graph:`) from rootName so field aliases
  // (`{rootName}__{field}`) match the GraphQL __typename, which has no prefix.
  const rootName = stripSourcePrefix(scope.rootName);
  const result = propertyFields(name, property, { ...scope, rootName });
  const extraFragments = [...new Set(result.extraFragments)];

  checkTypeConstraintIssues(property, {
    rootName,
    extraFragments,
    maxThreshold: scope.ctx.maxThreshold,
  });

  return { ...result, extraFragments };
}
