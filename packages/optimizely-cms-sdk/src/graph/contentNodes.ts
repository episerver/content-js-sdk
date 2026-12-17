import type { AnyProperty } from '../model/properties.js';
import { getAllContentTypes, getContentType } from '../model/contentTypeRegistry.js';
import { stripSourcePrefix } from '../util/baseTypeUtil.js';
import { isRecord } from '../util/general.js';
import type { TaxonomyTerm } from './options.js';
import type { PlatformAdapter } from './platform.js';

/** A piece of content in a Graph response, as far as the SDK reads it. */
export type ContentNode = Record<string, unknown> & {
  __typename: string;
  _metadata: Record<string, unknown> & {
    locale?: string;
    types?: string[];
    categories?: string[];
    resolvedCategories?: TaxonomyTerm[];
  };
  itemMetadata?: { categories?: string[] };
};

/** A piece of content as Graph answers it, rather than any other object. */
const isContentNode = (value: unknown): value is ContentNode =>
  isRecord(value) && typeof value.__typename === 'string' && isRecord(value._metadata);

/**
 * The names of a content node's `json` properties.
 *
 * A `json` property holds whatever the editor put there, which may well look
 * like content — walking into it risks rewriting somebody's data.
 */
function jsonPropertyNames(node: ContentNode): Set<string> {
  const contentType = getContentType(node.__typename);
  const properties: Record<string, AnyProperty> =
    contentType && 'properties' in contentType ? (contentType.properties ?? {}) : {};

  return new Set(
    Object.entries(properties)
      .filter(([, property]) => property?.type === 'json')
      .map(([name]) => name),
  );
}

/** Every piece of content in a response, the root included, outermost first. */
export function contentNodes(value: unknown): ContentNode[] {
  if (!isRecord(value)) return [];
  if (!isContentNode(value)) return Object.values(value).flatMap(contentNodes);

  const skipped = jsonPropertyNames(value);
  return [
    value,
    ...Object.entries(value)
      .filter(([key]) => !skipped.has(key))
      .flatMap(([, nested]) => contentNodes(nested)),
  ];
}

/** Copies a response, passing every piece of content through `transform` before walking into it. */
export function mapContentNodes(
  value: unknown,
  transform: (node: ContentNode) => ContentNode,
): unknown {
  if (Array.isArray(value)) return value.map(entry => mapContentNodes(entry, transform));
  if (!isRecord(value)) return value;

  const node = isContentNode(value) ? transform(value) : undefined;
  const skipped = node ? jsonPropertyNames(node) : new Set<string>();

  return Object.fromEntries(
    Object.entries(node ?? value).map(([key, nested]) => [
      key,
      skipped.has(key) ? nested : mapContentNodes(nested, transform),
    ]),
  );
}

/**
 * Moves the aliased `itemMetadata.categories` onto `_metadata`, for the item and
 * for every piece of content nested in it — content areas and the `item` of a
 * content reference carry the same alias.
 */
export const hoistCategories = (item: unknown): unknown =>
  mapContentNodes(item, node => {
    const { itemMetadata, ...rest } = node;
    const categories = itemMetadata?.categories;
    if (categories === undefined) return node;

    return { ...rest, _metadata: { ...node._metadata, categories } };
  });

// UNSET PROPERTIES

/** The property types Graph answers with a hollow object rather than with null. */
const HOLLOW_PROPERTY_TYPES = new Set(['contentReference', 'url', 'link']);

/** Whether a value holds nothing at all. `__typename` does not count as a value. */
function isUnset(value: unknown): boolean {
  if (value === null || value === undefined) return true;
  if (!isRecord(value) || Array.isArray(value)) return false;

  return Object.entries(value).every(
    ([key, entry]) => key === '__typename' || isUnset(entry),
  );
}

/**
 * The content type a response node belongs to.
 *
 * A registry key may be namespaced (`graph:Teaser`) while Graph answers with
 * the bare type name, the same mismatch `stripSourcePrefix` handles when
 * queries are generated. Two namespaced keys can share a bare name, and
 * guessing between them would be worse than leaving the node alone.
 */
function resolveContentType(name?: unknown): ReturnType<typeof getContentType> {
  // A Graph base type is never registered, and scanning for one costs more
  // than the lookup it would save.
  if (typeof name !== 'string' || !name || name.startsWith('_')) return undefined;

  const exact = getContentType(name);
  if (exact) return exact;

  const namespaced = getAllContentTypes().filter(
    entry => stripSourcePrefix(entry.key) === name,
  );
  return namespaced.length === 1 ? namespaced[0] : undefined;
}

/**
 * The properties declared for a response node.
 *
 * `_metadata.types` is read alongside `__typename` because a content area may
 * select a contract whose concrete implementations are never registered: Graph
 * answers with the concrete type name, and only the contract knows what its
 * properties are. `removeTypePrefix` un-aliases those fields from the same
 * list. The concrete type wins where both declare a name.
 */
function declaredProperties(
  node: Record<string, unknown>,
  typeKey?: string,
): Partial<Record<string, AnyProperty>> {
  const metadataTypes = isRecord(node._metadata) ? node._metadata.types : undefined;
  const names: unknown[] =
    typeKey ?
      [typeKey]
    : [node.__typename, ...(Array.isArray(metadataTypes) ? metadataTypes : [])];

  return names
    .map(resolveContentType)
    .map(contentType =>
      contentType && 'properties' in contentType ? (contentType.properties ?? {}) : {},
    )
    .reduce<Partial<Record<string, AnyProperty>>>(
      (acc, properties) => ({ ...properties, ...acc }),
      {},
    );
}

/** A hollow property with nothing filled in becomes `null`; an array of them loses its holes. */
const withoutHollowValue = (value: unknown): unknown =>
  Array.isArray(value) ? value.filter(entry => !isUnset(entry))
  : isUnset(value) ? null
  : value;

/**
 * Replaces a reference, `url` or `link` property with `null` when nothing was
 * filled in. Graph answers those with the full shape and every field null,
 * which is truthy, so a `content.image &&` guard would pass.
 *
 * Which properties those are comes from the content type, not from the shape of
 * the response: an authored `json` payload may look like anything, and the
 * `url` nested inside a reference that does point somewhere must survive.
 *
 * @param typeKey - The content type describing this value. Only an embedded
 *   component needs it; its fragment carries no `__typename` to look it up by.
 */
export function dropUnsetProperties(value: unknown, typeKey?: string): unknown {
  if (Array.isArray(value)) {
    return value.map(entry => dropUnsetProperties(entry, typeKey));
  }
  if (!isRecord(value)) return value;

  const properties = declaredProperties(value, typeKey);

  return Object.fromEntries(
    Object.entries(value).map(([name, nested]) => {
      const property = properties[name];
      // An array of references is declared once, on its items.
      const declared = property?.type === 'array' ? property.items : property;

      // Whatever the editor put there. Not ours to rewrite.
      if (declared?.type === 'json') return [name, nested];

      // An empty slot in an array is dropped rather than nulled: the inferred
      // element type is not nullable, and a hole is nothing anyone can render.
      const cleaned =
        declared && HOLLOW_PROPERTY_TYPES.has(declared.type) ?
          withoutHollowValue(nested)
        : nested;

      // Keep walking: a composition, a content area or a reference's `item` all
      // hold content of their own. Only a component is described by the declared
      // type — a reference's `{ key, url, item }` wrapper is not, and reading the
      // target's schema onto it would null the wrapper's own `url`.
      return [
        name,
        dropUnsetProperties(
          cleaned,
          declared?.type === 'component' ? declared.contentType?.key : undefined,
        ),
      ];
    }),
  );
}

/** One raw Graph item in the shape renderers expect, with categories hoisted and unset properties nulled. */
export const normalizeItem = (platform: PlatformAdapter, item: unknown): unknown =>
  dropUnsetProperties(hoistCategories(platform.normalize(item)));
