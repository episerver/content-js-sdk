/**
 * Manifest Types - API Wire Format
 *
 * These types represent the JSON structure for POST/GET /experimental/packages.
 * They're based on SDK types but adapted for the generator's expectations.
 */

import type { ContentTypes, Properties, DisplayTemplates } from '@optimizely/cms-sdk';

/** Manifest - the JSON accepted/returned by the API */
export type Manifest = {
  contentTypes: ManifestContentType[];
  displayTemplates?: ManifestDisplayTemplate[];
};

export type JsonContent = ManifestContentType | ManifestDisplayTemplate;
export const SupportedFunctionTypes = [
  'contentType',
  'contract',
  'displayTemplate',
] as const;
export type SupportedFunctionType = (typeof SupportedFunctionTypes)[number];

/**
 * Display Template (API format)
 * Based on SDK's DisplayTemplateVariant but adapted for API responses:
 * - All fields optional except key
 * - Simplified settings type (Record<string, any> instead of structured SettingsType)
 * - No __type marker or tag field
 */
export type ManifestDisplayTemplate = DisplayTemplates.DisplayTemplateVariant & {
  tag?: never;
};

/**
 * Content Type (API format)
 * Based on SDK's AnyContentType but adapted for API serialization:
 * - mayContainTypes uses string[] instead of ContentType<T>[] | string[]
 * - properties uses our adapted ManifestProperty
 * - compositionBehaviors added as optional (only on ComponentContentType in SDK, but needed at API level)
 * - contracts replaces extends and uses only the key of the contract
 */
export type ManifestContentType = Omit<
  ContentTypes.AnyContentType,
  'mayContainTypes' | 'properties' | 'extends' | 'baseType'
> & {
  mayContainTypes?: string[];
  properties?: Record<string, ManifestProperty>;
  compositionBehaviors?: Array<'sectionEnabled' | 'elementEnabled'>;
  baseType?: string;
  contracts?: string[];
  isContract?: boolean;
};

// PROPERTIES
// SDK property types, with the enum and type-reference shapes the generator expects

type BaseProperty = {
  format?: string;
  displayName?: string;
  description?: string;
  isRequired?: boolean;
  isLocalized?: boolean;
  group?: string;
  sortOrder?: number;
  indexingType?: string;
  displayMode?: string;
};

// Enum wrapper type supporting multiple formats:
// 1. SDK format (direct array): [{ value, displayName }, ...]
// 2. Manifest format (wrapped array): { values: [{ value, displayName }, ...] }
// 3. OpenAPI format (object map): { values: { "key": "display name", ... } }
type EnumWrapper<T> =
  | Array<{ value: T; displayName: string }>
  | { values: Array<{ value: T; displayName: string }> }
  | { values: { [key: string]: string } };

type StringProperty = Omit<Properties.StringProperty, 'enum'> & {
  enum?: EnumWrapper<string>;
};

type IntegerProperty = Omit<Properties.IntegerProperty, 'enum'> & {
  enum?: EnumWrapper<number>;
};

type FloatProperty = Omit<Properties.FloatProperty, 'enum'> & {
  enum?: EnumWrapper<number>;
};

// Type references (allowedTypes, restrictedTypes, contentType) are keys in the API format
type ContentProperty = Omit<
  Properties.ContentProperty,
  'allowedTypes' | 'restrictedTypes'
> & {
  allowedTypes?: string[];
  restrictedTypes?: string[];
};

type ContentReferenceProperty = Omit<
  Properties.ContentReferenceProperty,
  'allowedTypes' | 'restrictedTypes' | 'contentType'
> & {
  contentType?: string;
  allowedTypes?: string[];
  restrictedTypes?: string[];
};

type ComponentProperty = Omit<
  Properties.ComponentProperty<ContentTypes.AnyContentType>,
  'contentType'
> & {
  contentType: string;
};

type NonArrayProperty =
  | StringProperty
  | ContentProperty
  | Properties.BinaryProperty
  | Properties.BooleanProperty
  | Properties.DateTimeProperty
  | FloatProperty
  | IntegerProperty
  | Properties.UrlProperty
  | ContentReferenceProperty
  | Properties.RichTextProperty
  | Properties.JsonProperty
  | Properties.LinkProperty
  | ComponentProperty;

type ArrayProperty = BaseProperty & {
  type: 'array';
  items: NonArrayProperty;
  minItems?: number;
  maxItems?: number;
};

/** A content type property in the API format */
export type ManifestProperty = ArrayProperty | NonArrayProperty;
