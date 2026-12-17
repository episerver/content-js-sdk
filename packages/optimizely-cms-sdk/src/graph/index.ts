import {
  GraphContentResponseError,
  GraphHttpResponseError,
  OptimizelyGraphError,
} from './error.js';
import { logError, logWarning, SemanticAttributes } from '../telemetry/index.js';
import { withRequestSpan } from '../telemetry/spans.js';
import { setTelemetryOptions, type TelemetryOptions } from '../telemetry/settings.js';
import {
  DEFAULT_GRAPH_URL,
  DEFAULT_REQUEST_TIMEOUT,
  DEFAULT_USER_AGENT,
} from './constants.js';
import { authModeFor, resolveAuthHeaders, validateAuth } from './auth.js';
import {
  type GraphAuth,
  type GraphGetContentOptions,
  type GraphGetItemOptions,
  type GraphGetLinksOptions,
  type GraphGetPreviewOptions,
  type GraphOptions,
  type GraphQueryOptions,
  type GraphReference,
  type GraphSecrets,
  type GraphSlot,
  type PreviewParams,
  type ResolvedFragmentOptions,
  type ResolvedQueryOptions,
  DEFAULT_FRAGMENT_OPTIONS,
  defaultQueryOptions,
  normalizeGraphUrl,
  withDefaults,
} from './options.js';
import type { GraphGetItemsOptions, GraphGetTypedItemsOptions } from './itemsOptions.js';
import type { LinkItem } from './navigation.js';
import type { ContentProps } from '../infer.js';
import type { AnyContentType } from '../model/contentTypes.js';
import * as operations from './operations.js';
import { type PlatformAdapter, resolvePlatform } from './platform.js';

// PUBLIC TYPES

export type { GraphVariationInput } from './filters.js';
export type {
  GraphGetContentOptions,
  GraphGetItemOptions,
  GraphGetLinksOptions,
  GraphGetPreviewOptions,
  GraphOptions,
  GraphQueryOptions,
  GraphReference,
  GraphSlot,
  PreviewParams,
  OrderDirection,
} from './options.js';
export type {
  GraphGetItemsOptions,
  GraphGetTypedItemsOptions,
  ItemsSort,
  ItemsSortField,
  ItemsSortKey,
  SortableProperty,
} from './itemsOptions.js';
export type { ContentTypeMap, TypedClient, TypedContentMethods } from './typedClient.js';
export { createTypedClient, createTypedClientFromRegistry } from './typedClient.js';
export type {
  DamMode,
  GraphActingUser,
  GraphAuth,
  GraphAuthContext,
  GraphAuthHeaders,
  GraphAuthMode,
  GraphAuthResolver,
  GraphFragmentOptions,
  GraphPlatform,
  GraphSecrets,
  TaxonomyTerm,
  TaxonomyMode,
} from './options.js';

// RESPONSES

type GraphResponseBody = { data?: unknown; errors?: Array<{ message: string }> };

/** Surfaces the `errors` array Graph can return alongside an HTTP 200. */
function reportResponseErrors(
  json: GraphResponseBody,
  status: number,
  request: { query: string; variables: Record<string, unknown> },
): void {
  // Without this, an auth or permission failure returns no data and reads as
  // "content not found" at the call site.
  if (!json.errors?.length) return;

  if (!json.data) throw new GraphContentResponseError(json.errors, { status, request });

  // Partial data is still usable, so this stays a warning rather than a throw.
  logWarning('Graph returned errors alongside partial data', {
    [SemanticAttributes.HTTP_STATUS_CODE]: status,
    'graph.errors': json.errors.map(error => error.message).join('; '),
  });
}

/** The error a failed `fetch` becomes: a timeout or network failure gets an actionable message. */
function fetchError(error: unknown, requestTimeout: number): unknown {
  const isTimeout = (error as { name?: unknown } | null)?.name === 'TimeoutError';
  if (!(error instanceof TypeError) && !isTimeout) return error;

  const wrapped = new OptimizelyGraphError(
    isTimeout ?
      `Error when calling \`fetch\`: no response from Graph within ${requestTimeout} ms (\`requestTimeout\`). Try again later or raise the timeout.`
    : 'Error when calling `fetch`. Ensure the Graph URL is correct or try again later.',
  );
  wrapped.cause = error;

  return wrapped;
}

/** The error a non-2xx response becomes, using Graph's `errors` array when the body has one. */
function httpError(
  text: string,
  response: Response,
  request: { query: string; variables: Record<string, unknown> },
): GraphHttpResponseError {
  const options = { status: response.status, request };

  try {
    const json = JSON.parse(text) as GraphResponseBody;
    return json.errors ?
        new GraphContentResponseError(json.errors, options)
      : new GraphHttpResponseError(response.statusText, options);
  } catch {
    // When the response is not JSON
    return new GraphHttpResponseError(text, options);
  }
}

// GRAPH CLIENT

/** What a client method resolves to: whatever the operation it delegates to resolves to. */
type OperationResult<TOperation extends (...args: never[]) => Promise<unknown>> = Promise<
  Awaited<ReturnType<TOperation>>
>;

/** Fetches content from Optimizely Graph. */
export class GraphClient {
  apiKey: string;
  graphUrl: string;
  userAgent: string;

  /** Which credential each request carries. Unset means the single key is used. */
  readonly auth?: GraphAuth;

  /** The app key and secret the `hmac` mode signs with. */
  readonly secrets?: GraphSecrets;

  /**
   * Every setting the query builders read that comes from configuration,
   * assembled once so a call site cannot forget one.
   */
  readonly fragmentDefaults: ResolvedFragmentOptions;

  /** The resolved `query` group: what every request uses unless it overrides it. */
  readonly queryDefaults: ResolvedQueryOptions;

  /** How requests are built and responses read for the configured CMS product. */
  readonly platform: PlatformAdapter;

  /** Milliseconds before a Graph request is aborted. */
  readonly requestTimeout: number;

  // The key is required, other options have defaults or can be set globally
  constructor(apiKey: string, options: Omit<GraphOptions, 'apiKey'> = {}) {
    validateAuth(options.auth, options.secrets);

    this.apiKey = apiKey;
    // eslint-disable-next-line @typescript-eslint/prefer-nullish-coalescing -- an empty URL (unset env var) falls back too
    this.graphUrl = normalizeGraphUrl(options.graphUrl || DEFAULT_GRAPH_URL);
    this.userAgent = options.userAgent ?? DEFAULT_USER_AGENT;
    this.auth = options.auth;
    this.secrets = options.secrets;

    this.fragmentDefaults = withDefaults(DEFAULT_FRAGMENT_OPTIONS, options.fragment);
    this.queryDefaults = withDefaults(defaultQueryOptions(options.auth), options.query);
    this.platform = resolvePlatform(options.platform);
    this.requestTimeout = options.requestTimeout ?? DEFAULT_REQUEST_TIMEOUT;
  }

  // TRANSPORT

  /** Perform a GraphQL query with variables */
  // eslint-disable-next-line @typescript-eslint/max-params -- public API
  async request(
    query: string,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any, @typescript-eslint/explicit-module-boundary-types -- public API
    variables: any,
    previewToken?: string,
    cache: boolean = true,
    slot?: GraphSlot,
    stored: boolean = false,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- public API
  ): Promise<any> {
    return withRequestSpan(
      {
        graphUrl: this.graphUrl,
        userAgent: this.userAgent,
        cache,
        slot: slot ?? 'Current',
        hasPreviewToken: !!previewToken,
        authMode: authModeFor(this.auth, previewToken),
        platform: this.platform.name,
      },
      async span => {
        const url = new URL(this.graphUrl);

        // Append cache parameter to control caching behavior
        url.searchParams.append('cache', cache.toString());

        if (stored) {
          url.searchParams.append('stored', 'true');
        }

        // Serialized up front rather than inline in `fetch`: an HMAC signature
        // covers a hash of the body, so the resolver has to see the same bytes.
        const body = JSON.stringify({ query, variables });

        const headers: Record<string, string> = {
          'Content-Type': 'application/json',
          'User-Agent': this.userAgent,
          ...(await resolveAuthHeaders(
            { url: url.toString(), method: 'POST', body },
            { apiKey: this.apiKey, auth: this.auth, previewToken, secrets: this.secrets },
          )),
        };

        if (stored) {
          headers['cg-stored-query'] = 'template';
        }

        if (slot === 'New') {
          headers['cg-query-new'] = 'true';
        }

        // The thrown error is recorded on the span by `createSpan`.
        const response = await fetch(url, {
          method: 'POST',
          headers,
          body,
          signal: AbortSignal.timeout(this.requestTimeout),
        }).catch((error: unknown) => {
          throw fetchError(error, this.requestTimeout);
        });

        // Record HTTP status code
        span.setAttribute(SemanticAttributes.HTTP_STATUS_CODE, response.status);

        if (!response.ok) {
          const text = await response.text().catch((error: unknown) => {
            logError('Error reading response text', error as Error, {
              [SemanticAttributes.HTTP_STATUS_CODE]: response.status,
            });
            return response.statusText;
          });

          throw httpError(text, response, { query, variables });
        }

        const json = (await response.json()) as GraphResponseBody;
        reportResponseErrors(json, response.status, { query, variables });

        return json.data;
      },
    );
  }

  // CONTENT FETCHING

  /**
   * Fetches content from the CMS based on the provided path or options.
   *
   * If a string is provided, it is treated as a content path. If an object is provided,
   * it may include both a path and a variation to filter the content.
   *
   * @param path - A string representing the content path
   * @param options - Options to include or exclude variations
   *
   * @param contentType - A string representing the content type. If omitted, the method
   *   will try to get the content type name from the CMS.
   *
   * @returns An array of all items matching the path and options. Returns an empty array if no content is found.
   */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- public API
  async getContentByPath<T = any>(
    path: string,
    options?: GraphGetContentOptions,
  ): OperationResult<typeof operations.getContentByPath<T>> {
    return operations.getContentByPath<T>(this, path, options);
  }

  /** The draft content a preview token points at. */
  async getPreviewContent(
    params: PreviewParams,
    options?: GraphGetPreviewOptions,
  ): OperationResult<typeof operations.getPreviewContent> {
    return operations.getPreviewContent(this, params, options);
  }

  /**
   * Unified content fetching method using GraphReference.
   * Fetches content by key with optional locale and version parameters.
   *
   * Supports both object and string formats:
   * - Object: `{ key: '880777d5a2824399b07e93e3ca70668e', locale: 'en', version: '123' }`
   * - String: `graph://source/type/key?loc=en&ver=123`
   *
   * **Priority rules:**
   * - If `version` is specified, it takes priority (ignores locale-based filtering)
   * - If only `locale` is specified, fetches latest published version in that locale
   * - If neither specified, fetches latest published version
   *
   * **Note:** This method always returns published content. To fetch draft content,
   * use `getPreviewContent()` with a preview token instead.
   * @param reference - GraphReference object or string in graph:// format
   * @param previewToken - Optional preview token for preview mode
   * @returns The requested content item, or null if not found
   *
   * @example
   * ```typescript
   * // Fetch latest published content by key
   * const content = await client.getContent({ key: '880777d5a2824399b07e93e3ca70668e' });
   *
   * // Fetch latest published content in specific locale
   * const content = await client.getContent({ key: '880777d5a2824399b07e93e3ca70668e', locale: 'en' });
   *
   * // Fetch specific version (version has priority over locale)
   * const content = await client.getContent({
   *   key: '880777d5a2824399b07e93e3ca70668e',
   *   version: '123',
   *   locale: 'en' // This will be ignored when version is specified
   * });
   *
   * // Using string format
   * const content = await client.getContent('graph://cms/Page/880777d5a2824399b07e93e3ca70668e?loc=en&ver=123');
   *
   * // With preview token
   * const content = await client.getContent({ key: '880777d5a2824399b07e93e3ca70668e', version: '123' }, { previewToken: 'token' });
   * ```
   */
  async getContent(
    reference: string | GraphReference,
    options?: GraphGetItemOptions,
  ): OperationResult<typeof operations.getContent> {
    return operations.getContent(this, reference, options);
  }

  // NAVIGATION

  /**
   * Given the path or reference of a page, return its "path" (i.e. a list of ancestor pages).
   *
   * Supports both URL path (string) and GraphReference formats:
   * - String: URL path like `/blog/post-1`
   * - GraphReference: Object like `{ key: '880777d5a2824399b07e93e3ca70668e', locale: 'en' }`
   * - String format: `graph://cms/Page/880777d5a2824399b07e93e3ca70668e?loc=en`
   *
   * @param input - URL path string or GraphReference object/string
   * @param options - Optional host and locales filters
   * @returns A list with the metadata information of all ancestors sorted from top-most to current
   *
   * @example
   * ```typescript
   * // Using path
   * const path = await client.getPath('/blog/post-1');
   *
   * // Using GraphReference
   * const path = await client.getPath({ key: '880777d5a2824399b07e93e3ca70668e', locale: 'en' });
   *
   * // Using string format
   * const path = await client.getPath('graph://Page/880777d5a2824399b07e93e3ca70668e?loc=en');
   * ```
   */
  async getPath(
    reference: string | GraphReference,
    options?: GraphGetLinksOptions,
  ): OperationResult<typeof operations.getPath> {
    return operations.getPath(this, reference, options);
  }

  /**
   * Given the path or reference of a page, get its children of one content type,
   * as full content. Children of other types are left out.
   *
   * @returns The children, or `null` when the page does not exist
   *
   * @example
   * ```typescript
   * const articles = await client.getItems('/blog', {
   *   type: ArticlePage,
   *   sort: { property: 'publishDate', direction: 'DESC' },
   *   limit: 10,
   * });
   * ```
   */
  getItems<TContentType extends AnyContentType>(
    reference: string | GraphReference,
    options: GraphGetTypedItemsOptions<TContentType>,
  ): Promise<Array<ContentProps<TContentType>> | null>;
  /** Like the typed overload, with the content type given by its key. */
  getItems(
    reference: string | GraphReference,
    options: GraphGetTypedItemsOptions<string>,
  ): Promise<Array<ContentProps<AnyContentType>> | null>;
  // Last, so `ReturnType<GraphClient['getItems']>` gives the link items.
  /**
   * Given the path or reference of a page, get its "items" (i.e. the children pages)
   *
   * Supports both URL path (string) and GraphReference formats:
   * - String: URL path like `/blog`
   * - GraphReference: Object like `{ key: '880777d5a2824399b07e93e3ca70668e', locale: 'en' }`
   * - String format: `graph://Page/880777d5a2824399b07e93e3ca70668e?loc=en`
   *
   * @param input - URL path string or GraphReference object/string
   * @param options - Optional host, locales filters, and sort order
   * @returns A list with the metadata information of all child/descendant pages
   *
   * @example
   * ```typescript
   * // Using path
   * const items = await client.getItems('/blog');
   *
   * // Using GraphReference
   * const items = await client.getItems({ key: '880777d5a2824399b07e93e3ca70668e', locale: 'en' });
   *
   * // Using string format
   * const items = await client.getItems('graph://Page/880777d5a2824399b07e93e3ca70668e?loc=en');
   *
   * // Newest first (the default is the order editors set in the CMS)
   * const items = await client.getItems('/blog', {
   *   sort: { by: 'published', direction: 'DESC' },
   * });
   * ```
   */
  getItems(
    reference: string | GraphReference,
    options?: GraphGetItemsOptions,
  ): Promise<LinkItem[] | null>;
  async getItems(
    reference: string | GraphReference,
    options?: GraphGetItemsOptions | GraphGetTypedItemsOptions<AnyContentType | string>,
  ): Promise<unknown[] | null> {
    return operations.getItems(this, reference, options);
  }
}

// GLOBAL CONFIGURATION

// Global configuration for client factory
let globalGraphConfig: GraphOptions | null = null;

/**
 * Sets the global graph configuration to be used by getClient()
 * @internal This is called automatically when config is called
 */
function setGraphConfig(config: GraphOptions | undefined) {
  if (config) {
    globalGraphConfig = config;
  }
}

/**
 * Gets the global graph configuration
 * @internal
 */
export const getGraphConfig = (): GraphOptions | null => globalGraphConfig;

/**
 * Configure the Optimizely Graph client with your settings.
 *
 * Call this function once at the start of your application.
 * After configuration, you can use getClient() anywhere in your app.
 *
 * @param config - The graph configuration object with your API key and optional settings
 *
 * @example
 * ```tsx
 * // In your root layout or app entry point
 * import { config } from '@optimizely/cms-sdk';
 *
 * config({
 *   apiKey: process.env.OPTIMIZELY_GRAPH_SINGLE_KEY!,
 *   graphUrl: process.env.OPTIMIZELY_GRAPH_GATEWAY, // optional
 *   fragment: { richTextFormat: 'json' }, // optional
 *   query: { cache: true, host: 'https://www.example.com' }, // optional
 *   telemetry: { componentMetrics: false }, // optional
 * });
 *
 * export default function RootLayout({ children }) {
 *   return <html><body>{children}</body></html>;
 * }
 * ```
 */
export function config({
  telemetry,
  ...options
}: GraphOptions & { telemetry?: TelemetryOptions }): void {
  if (
    !options.apiKey ||
    typeof options.apiKey !== 'string' ||
    options.apiKey.trim().length === 0
  ) {
    throw new OptimizelyGraphError(
      'Invalid Optimizely Graph API key: key must be a non-empty string. ' +
        'Check that your environment variable is set correctly (e.g., process.env.OPTIMIZELY_GRAPH_SINGLE_KEY).',
    );
  }

  // Checked here as well as in the constructor so a malformed `auth` fails when the app
  // starts up rather than on whichever request happens to build a client first.
  validateAuth(options.auth, options.secrets);
  resolvePlatform(options.platform);

  setGraphConfig(options);
  setTelemetryOptions(telemetry);
}

const mergeGraphOptions = (
  base: GraphOptions,
  override: Partial<GraphOptions> = {},
): GraphOptions => ({
  ...base,
  ...override,
  fragment: { ...base.fragment, ...override.fragment },
  query: { ...base.query, ...override.query },
});

/**
 * Creates and returns a GraphClient instance using the global configuration.
 *
 * The graph configuration must be set first using config().
 *
 * @param overrideOptions - Optional GraphOptions to override the global configuration
 * @returns A configured GraphClient instance
 * @throws Error if graph configuration is not set
 *
 * @example
 * ```ts
 * // In your root layout (e.g., layout.tsx)
 * import { config } from '@optimizely/cms-sdk';
 *
 * config({
 *   apiKey: process.env.OPTIMIZELY_GRAPH_SINGLE_KEY!,
 *   graphUrl: process.env.OPTIMIZELY_GRAPH_GATEWAY, // optional
 *   query: { host: 'https://www.example.com' }, // optional
 * });
 *
 * // In your components
 * import { getClient } from '@optimizely/cms-sdk';
 *
 * const client = getClient();
 * const content = await client.getContentByPath('/my-page/');
 *
 * // Or override config for specific use cases
 * const customClient = getClient({ query: { host: 'https://custom.example.com' } });
 * const jsonOnly = getClient({ fragment: { richTextFormat: 'json' } });
 * ```
 */
export function getClient(overrideOptions?: Partial<GraphOptions>): GraphClient {
  if (!globalGraphConfig) {
    throw new OptimizelyGraphError(
      'The Graph client is not configured. Call config() in the application entry point.',
    );
  }

  const options = mergeGraphOptions(globalGraphConfig, overrideOptions);

  return new GraphClient(options.apiKey, options);
}
