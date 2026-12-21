import type { AnyProperty } from './properties.js';

// Main base types
export const MAIN_BASE_TYPES = [
  '_component',
  '_experience',
  '_section',
  '_page',
] as const;

// Media-related base types
export const MEDIA_BASE_TYPES = ['_image', '_media', '_video'] as const;

// Other base types
export const OTHER_BASE_TYPES = ['_folder'] as const;

// All base types including media and other types
export const ALL_BASE_TYPES = [
  ...MAIN_BASE_TYPES,
  ...MEDIA_BASE_TYPES,
  ...OTHER_BASE_TYPES,
] as const;

export type BaseTypes = (typeof ALL_BASE_TYPES)[number];
export type MediaStringTypes = (typeof MEDIA_BASE_TYPES)[number];
export type CombinedBaseTypes = BaseTypes | MediaStringTypes;
export type PropertiesRecord = Record<string, AnyProperty>;

/** A "Base" content type that includes all common attributes for all content types */
type BaseContentType = {
  key: string;
  displayName: string;
  extends?: AnyContract | AnyContract[];
  properties?: PropertiesRecord;
};

/** Represents the required values to be provided to make a Contract type */
export type SuppliedContractValues<
  TProperties extends PropertiesRecord = PropertiesRecord,
> = {
  key: string;
  displayName: string;
  properties?: TProperties;
  baseType?: never;
};

type InnerContractValues<TProperties extends PropertiesRecord = PropertiesRecord> = {
  isContract: true;
  __type: 'contract';

  /**
   * Phantom property, never set at runtime. It makes `TProperties` invariant, which stops
   * TypeScript from subtype-reducing a union of contracts (as inferred from
   * `extends: [A, B]`) down to the one with the fewest properties.
   */
  // eslint-disable-next-line @typescript-eslint/naming-convention -- public API
  readonly __properties?: (properties: TProperties) => TProperties;
};

/** Represents the Contract type in CMS */
export type Contract<TProperties extends PropertiesRecord = PropertiesRecord> =
  SuppliedContractValues<TProperties> & InnerContractValues<TProperties>;

/** A contract with any properties. Use this when passing a contract around. */
// `__properties` is invariant, so no narrower argument would accept every contract
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- public API
export type AnyContract = SuppliedContractValues & InnerContractValues<any>;

/** Convert union to intersection type */
type UnionToIntersection<TUnion> =
  (TUnion extends unknown ? (k: TUnion) => void : never) extends (
    (k: infer TIntersection) => void
  ) ?
    TIntersection
  : never;

/** Extract properties from contracts without distributing */
type ExtractContractProperties<TContract> =
  TContract extends Contract<infer TProperties> ? TProperties : never;

/** Type-level property merging - mirrors the runtime getMergedProps function */
type MergedPropertiesType<T extends AnyContentType> = ('extends' extends keyof T ?
  T['extends'] extends unknown[] ?
    UnionToIntersection<ExtractContractProperties<T['extends'][number]>>
  : T['extends'] extends Contract<infer TProperties> ? TProperties
  : {}
: {}) &
  ('properties' extends keyof T ? T['properties'] : {});

/** Utility type for content types that don't support composition behaviors */
type SkipCompositionBehaviors<T> = Omit<T, 'compositionBehaviors'>;

/**
 * Content type keys allowed in `mayContainTypes`.
 * Only accepts keys of content types whose baseType is `_page`, `_experience`, or `_folder`.
 * Object form or registered key (autocomplete via {@link MayContainRegistry}); any string still allowed.
 */
export type MayContainKey =
  | ContentType<PageContentType | ExperienceContentType | FolderContentType>
  | keyof MayContainRegistry
  | '_self'
  | (string & {});

/** Represents the Page type  in CMS */
export type PageContentType = SkipCompositionBehaviors<
  BaseContentType & {
    baseType: '_page';
    mayContainTypes?: Array<MayContainKey>;
  }
>;

/** Represents the Experience type  in CMS */
export type ExperienceContentType = SkipCompositionBehaviors<
  BaseContentType & {
    baseType: '_experience';
    mayContainTypes?: Array<MayContainKey>;
  }
>;

/** Represents the Folder (Used in the asset panel to organizing content and not in Graph) type in CMS */
export type FolderContentType = SkipCompositionBehaviors<
  BaseContentType & {
    baseType: '_folder';
    mayContainTypes?: Array<MayContainKey | ContentType<AnyContentType>>;
  }
>;

/** Represents the "Component" type (also called "Block") in CMS */
export type ComponentContentType = BaseContentType & {
  baseType: '_component';
  compositionBehaviors?: Array<
    'sectionEnabled' | 'elementEnabled' | 'formsElementEnabled'
  >;
  mayContainTypes?: Array<ContentType<ComponentContentType> | '_self' | string>;
};

/** This content type is used only internally */
export type SectionContentType = SkipCompositionBehaviors<
  BaseContentType & {
    baseType: '_section';
  }
>;

/** Represents a "Media" content type (Image, Media, Video) */
export type MediaContentType = SkipCompositionBehaviors<
  BaseContentType & {
    baseType: MediaStringTypes;
  }
>;

/** All possible content types */
export type AnyContentType =
  | ComponentContentType
  | ExperienceContentType
  | PageContentType
  | FolderContentType
  | SectionContentType
  | MediaContentType;

export type ContentType<T extends AnyContentType = AnyContentType> = Omit<
  T,
  'properties'
> & {
  properties: MergedPropertiesType<T>;
  __type: 'contentType';
};

// Global registry for custom content type keys - can be augmented per project
export interface ContentTypeRegistry {
  // Developers can add custom content types here via module augmentation
}

// Global registry for keys allowed in `mayContainTypes` - can be augmented per project.
// Only holds keys of content types whose baseType is _page, _experience, or _folder.
export interface MayContainRegistry {
  // Developers can add allowed container child keys here via module augmentation
}

/** All possible content types for allowed and restricted fields */
export type PermittedTypes =
  | AnyContract
  | ContentType
  | CombinedBaseTypes
  | keyof ContentTypeRegistry
  | '_self'
  | (string & {});
