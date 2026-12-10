import type { Span } from '@opentelemetry/api';
import { getTracer } from './tracer.js';
import { createSpan } from './tracer.js';
import { SemanticAttributes } from './attributes.js';
import type { PreviewParams, GraphReference } from '../graph/index.js';

// Fragment and Query Generation Helpers

/**
 * Span for fragment generation at the root level.
 * Only created when fragments are actually generated (not when cached).
 */
export function startFragmentSpan(
  contentType: string,
  {
    damEnabled,
    threshold,
    suffix,
    formsEnabled = false,
  }: { damEnabled: boolean; threshold: number; suffix: string; formsEnabled?: boolean },
): Span {
  const tracer = getTracer();
  return tracer.startSpan('optimizely.fragment.create', {
    attributes: {
      [SemanticAttributes.OPTI_CONTENT_TYPE]: contentType,
      [SemanticAttributes.OPTI_DAM_ENABLED]: damEnabled,
      [SemanticAttributes.OPTI_FORMS_ENABLED]: formsEnabled,
      [SemanticAttributes.OPTI_FRAGMENT_THRESHOLD]: threshold,
      [SemanticAttributes.OPTI_FRAGMENT_SUFFIX]: suffix,
    },
  });
}

/**
 * Span for single content query generation.
 * Only created when queries are actually generated (not when cached).
 */
export function startSingleQuerySpan(
  contentType: string,
  damEnabled: boolean,
  formsEnabled: boolean = false,
): Span {
  const tracer = getTracer();
  return tracer.startSpan('optimizely.query.create', {
    attributes: {
      [SemanticAttributes.OPTI_QUERY_TYPE]: 'single',
      [SemanticAttributes.OPTI_CONTENT_TYPE]: contentType,
      [SemanticAttributes.OPTI_DAM_ENABLED]: damEnabled,
      [SemanticAttributes.OPTI_FORMS_ENABLED]: formsEnabled,
    },
  });
}

/**
 * Span for multiple content query generation.
 * Only created when queries are actually generated (not when cached).
 */
export function startMultipleQuerySpan(
  contentType: string,
  damEnabled: boolean,
  formsEnabled: boolean = false,
): Span {
  const tracer = getTracer();
  return tracer.startSpan('optimizely.query.create', {
    attributes: {
      [SemanticAttributes.OPTI_QUERY_TYPE]: 'multiple',
      [SemanticAttributes.OPTI_CONTENT_TYPE]: contentType,
      [SemanticAttributes.OPTI_DAM_ENABLED]: damEnabled,
      [SemanticAttributes.OPTI_FORMS_ENABLED]: formsEnabled,
    },
  });
}

// GraphQL Request Helpers

/**
 * Which credential a Graph request carried. Never the credential itself.
 *
 * `custom` is a caller-supplied resolver; the named schemes are the built-in modes.
 */
export type AuthMode = 'single' | 'preview' | 'custom' | 'hmac' | 'bearer';

/** What a Graph request span records about the request. */
export type RequestSpanAttributes = {
  graphUrl: string;
  userAgent: string;
  cache: boolean;
  slot: string;
  hasPreviewToken: boolean;
  authMode: AuthMode;
  platform: string;
};

/**
 * Wraps request operation in span.
 */
export const withRequestSpan = <T>(
  request: RequestSpanAttributes,
  fn: (span: Span) => Promise<T>,
): Promise<T> =>
  createSpan('optimizely.graph.request', async span => {
    span.setAttributes({
      [SemanticAttributes.HTTP_METHOD]: 'POST',
      [SemanticAttributes.HTTP_URL]: request.graphUrl,
      [SemanticAttributes.HTTP_USER_AGENT]: request.userAgent,
      [SemanticAttributes.OPTI_CACHE_ENABLED]: request.cache,
      [SemanticAttributes.OPTI_SLOT]: request.slot,
      [SemanticAttributes.OPTI_PREVIEW_TOKEN]: request.hasPreviewToken,
      [SemanticAttributes.OPTI_AUTH_MODE]: request.authMode,
      [SemanticAttributes.OPTI_PLATFORM]: request.platform,
    });
    return fn(span);
  });

/**
 * Wraps getContentByPath in span.
 */
export const withGetContentByPathSpan = <T>(
  path: string,
  cache: boolean,
  fn: (span: Span) => Promise<T>,
): Promise<T> =>
  createSpan('optimizely.content.get_by_path', async span => {
    span.setAttributes({
      [SemanticAttributes.OPTI_CONTENT_PATH]: path,
      [SemanticAttributes.OPTI_CACHE_ENABLED]: cache,
    });
    return fn(span);
  });

/**
 * Wraps getPreviewContent in span.
 */
export const withGetPreviewContentSpan = <T>(
  params: PreviewParams,
  fn: (span: Span) => Promise<T>,
): Promise<T> =>
  createSpan('optimizely.content.get_preview', async span => {
    span.setAttributes({
      [SemanticAttributes.OPTI_CONTENT_KEY]: params.key,
      [SemanticAttributes.OPTI_PREVIEW_TOKEN]: true,
      [SemanticAttributes.OPTI_PREVIEW_MODE]: params.ctx,
      [SemanticAttributes.OPTI_PREVIEW_VERSION]: params.ver,
      [SemanticAttributes.OPTI_PREVIEW_LOCALE]: params.loc,
    });
    return fn(span);
  });

/**
 * Wraps getContent in span.
 */
export const withGetContentSpan = <T>(
  ref: GraphReference,
  fn: (span: Span) => Promise<T>,
): Promise<T> =>
  createSpan('optimizely.content.get', async span => {
    span.setAttributes({
      [SemanticAttributes.OPTI_CONTENT_KEY]: ref.key,
      // An empty locale or version means unset, like a missing one.
      // eslint-disable-next-line @typescript-eslint/prefer-nullish-coalescing -- see above
      [SemanticAttributes.OPTI_CONTENT_LOCALE]: ref.locale || 'default',
      // eslint-disable-next-line @typescript-eslint/prefer-nullish-coalescing -- see above
      [SemanticAttributes.OPTI_CONTENT_VERSION]: ref.version || 'latest',
    });
    return fn(span);
  });

// Component Resolution Helpers

/**
 * Creates span for component resolution in ComponentRegistry.
 */
export function startComponentResolveSpan(contentType: string, tag?: string): Span {
  const tracer = getTracer();
  return tracer.startSpan('optimizely.component.resolve', {
    attributes: {
      [SemanticAttributes.OPTI_COMPONENT_TYPE]: contentType,
      ...(tag && { [SemanticAttributes.OPTI_COMPONENT_TAG]: tag }),
    },
  });
}

/**
 * Wraps a component render in a span named `optimizely.<framework>.render_component`.
 */
export const withComponentRenderSpan = <T>(
  framework: string,
  contentType: string,
  hasTag: boolean,
  hasDisplaySettings: boolean,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- public API
  fn: (span: any) => Promise<T>,
  // eslint-disable-next-line @typescript-eslint/max-params -- public API
): Promise<T> =>
  createSpan(`optimizely.${framework}.render_component`, async span => {
    span.setAttributes({
      [SemanticAttributes.OPTI_COMPONENT_TYPE]: contentType,
      [SemanticAttributes.OPTI_COMPONENT_HAS_TAG]: hasTag,
      [SemanticAttributes.OPTI_COMPONENT_HAS_DISPLAY_SETTINGS]: hasDisplaySettings,
    });
    return fn(span);
  });
