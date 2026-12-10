import type { AnyContentType, AnyContract } from './contentTypes.js';

export type RegistryEntry = AnyContentType | AnyContract;

/** Types the application registered through `initContentTypeRegistry`. */
let registeredTypes: RegistryEntry[] = [];

/**
 * Types added by the SDK itself, currently the Optimizely Forms elements.
 *
 * Kept apart from `registeredTypes` so that `init` and `addToContentTypeRegistry` can
 * be called in either order without one wiping the other.
 */
const addedTypes: RegistryEntry[] = [];

/**
 * Bumped whenever either list changes, so callers that cache a snapshot of the
 * registry can tell it has gone stale. See `getCachedContentTypes`.
 */
let registryVersion = 0;

/** Returns a value that changes whenever the registry contents change. */
export const getRegistryVersion = (): number => registryVersion;

/** Returns the contracts reached through `extends` that the registry is missing. */
const implicitContracts = (registry: RegistryEntry[]): RegistryEntry[] => {
  const keys = new Set(registry.map(entry => entry.key));

  return registry.flatMap(entry =>
    ('extends' in entry ? [entry.extends].flat() : []).filter(contract => {
      if (!contract || keys.has(contract.key)) return false;
      keys.add(contract.key);
      return true;
    }),
  ) as RegistryEntry[];
};

/** Initializes the content type registry */
export const init = (registry: RegistryEntry[]): void => {
  registeredTypes = [...registry, ...implicitContracts(registry)];
  registryVersion++;
};

/** Get the Component from a content type name */
export const getContentType = (name: string): RegistryEntry | undefined =>
  registeredTypes.find(c => c.key === name) ?? addedTypes.find(c => c.key === name);

/**
 * Adds content types to the registry without replacing existing entries
 * (internal use only).
 *
 * Types already present are skipped: this runs on every hot reload, and
 * duplicates would otherwise pile up and be emitted into generated queries.
 */
export const addToContentTypeRegistry = (types: AnyContentType[]): void => {
  const added = types.filter(type => getContentType(type.key) === undefined);
  if (added.length === 0) return;

  addedTypes.push(...added);
  registryVersion++;
};

/** Get all the content types */
export const getAllContentTypes = (): RegistryEntry[] =>
  addedTypes.length === 0 ? registeredTypes : [...registeredTypes, ...addedTypes];

/** Get the Component from a base type */
export const getContentTypeByBaseType = (name: string): AnyContentType[] =>
  getAllContentTypes().filter(
    (c): c is AnyContentType => 'baseType' in c && c.baseType === name,
  );

/**
 * Check if a content type is registered in the registry.
 * Useful for validating content types before attempting to fetch or render them.
 *
 * @param key - The content type key to check
 * @returns true if the content type is registered, false otherwise
 *
 * @example
 * ```typescript
 * if (isContentTypeRegistered('BlogPage')) {
 *   const content = await client.getContentByPath('/blog/post-1');
 * }
 * ```
 */
export const isContentTypeRegistered = (key: string): boolean =>
  getContentType(key) !== undefined;
