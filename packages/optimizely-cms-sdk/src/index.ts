// Content type and display template
export type { PropertyGroupType } from './model/index.js';
export {
  buildConfig,
  contentType,
  contract,
  displayTemplate,
  isContentType,
  isContract,
  isDisplayTemplate,
  isContentTypeRegistered,
  initContentTypeRegistry,
  initDisplayTemplateRegistry,
} from './model/index.js';

export type {
  ContentTypeAnnotations,
  ComponentLabels,
  RoleLabel,
  IntentLabel,
  ContentTypeLabel,
} from './model/annotations.js';

// Stand-in content, for previewing a component without a CMS round trip
export { generateMockContent } from './render/mockContent.js';
export { withMock, mockOf } from './render/withMock.js';
export type {
  ComponentMock,
  FakerLike,
  MockContentOptions,
  MockData,
  MockDataFactory,
  MockDataOverrides,
  MockDataSource,
} from './render/mockContent.js';

// GraphQL
export type {
  GraphGetContentOptions,
  GraphGetItemsOptions,
  GraphGetTypedItemsOptions,
  GraphGetLinksOptions,
  GraphVariationInput,
  ItemsSort,
  ItemsSortField,
  ItemsSortKey,
  OrderDirection,
  SortableProperty,
} from './graph/index.js';
export {
  GraphClient,
  getClient,
  config,
  createTypedClient,
  createTypedClientFromRegistry,
} from './graph/index.js';
export { getHost } from './util/host.js';
export type { GetHostOptions } from './util/host.js';

// GraphQL types
export type {
  PreviewParams,
  GraphReference,
  GraphAuth,
  GraphAuthContext,
  GraphAuthHeaders,
  GraphAuthMode,
  GraphAuthResolver,
  GraphActingUser,
  GraphSecrets,
  GraphOptions,
  GraphFragmentOptions,
  GraphGetItemOptions,
  GraphGetPreviewOptions,
  GraphQueryOptions,
  GraphSlot,
  GraphPlatform,
  DamMode,
  TaxonomyTerm,
  TaxonomyMode,
  ContentTypeMap,
  TypedClient,
  TypedContentMethods,
} from './graph/index.js';
export type { TelemetryOptions } from './telemetry/settings.js';

// Provided content types and experiences
export {
  BlankSectionContentType,
  BlankExperienceContentType,
} from './model/internalContentTypes.js';

// Optimizely Forms content types
export type { OptiFormsContainerContentType } from './model/formContentTypes.js';
export {
  OptiFormsContainerDataContentType,
  OptiFormsTextboxElementContentType,
  OptiFormsTextareaElementContentType,
  OptiFormsNumberElementContentType,
  OptiFormsRangeElementContentType,
  OptiFormsUrlElementContentType,
  OptiFormsChoiceElementContentType,
  OptiFormsSelectionElementContentType,
  OptiFormsSubmitElementContentType,
  OptiFormsResetElementContentType,
  OptiFormsDependencyRuleContentType,
  OptiFormsConditionContentType,
} from './model/formContentTypes.js';

// Namespaces for errors, types, and utilities
export * as GraphErrors from './graph/error.js';
export * as ContentTypes from './model/contentTypes.js';
export type * as BuildConfig from './model/buildConfig.js';
export * as DisplayTemplates from './model/displayTemplates.js';
export type * as Properties from './model/properties.js';

// Type inference and asset utilities
export type { ContentProps } from './infer.js';
export type { JsonValue, JsonObject, JsonArray, JsonPrimitive } from './infer.js';

// Dam assets
export { damAssets } from './render/assets.js';

// Re-export types needed for declaration file generation in consuming libraries
export type {
  AnyContentType,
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
} from './model/contentTypes.js';

export type {
  DisplayTemplate,
  DisplayTemplateVariant,
} from './model/displayTemplates.js';
