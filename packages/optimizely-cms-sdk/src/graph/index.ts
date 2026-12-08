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
  type GraphGetItemsOptions,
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
import * as operations from './operations.js';
import { type PlatformAdapter, resolvePlatform } from './platform.js';

// PUBLIC TYPES

export { GraphVariationInput } from './filters.js';
export {
  GraphGetContentOptions,
  GraphGetItemOptions,
  GraphGetItemsOptions,
  GraphGetLinksOptions,
  GraphGetPreviewOptions,
  GraphOptions,
  GraphQueryOptions,
  GraphReference,
  GraphSlot,
  PreviewParams,
  OrderBy,
  OrderDirection,
  ContentMetadataOrderByInput,
  ItemMetadataOrderByInput,
  ChangesetMetadataOrderByInput,
} from './options.js';
export {
  createTypedClient,
  createTypedClientFromRegistry,
  ContentTypeMap,
  TypedClient,
  TypedContentMethods,
  TypedOrderBy,
} from './typed-client.js';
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

/** Surfaces the `errors` array Graph can return alongside an HTTP 200. */
function reportResponseErrors(
  json: any,
  status: number,
  request: { query: string; variables: any },
): void {
  // Without this, an auth or permission failure returns no data and reads as
  // "content not found" at the call site.
  if (!json.errors?.length) return;

  if (!json.data) throw new GraphContentResponseError(json.errors, { status, request });

  // Partial data is still usable, so this stays a warning rather than a throw.
  logWarning('Graph returned errors alongside partial data', {
    [SemanticAttributes.HTTP_STATUS_CODE]: status,
    'graph.errors': json.errors
      .map((error: { message: string }) => error.message)
      .join('; '),
  });
}

// GRAPH CLIENT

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
  async request(
    query: string,
    variables: any,
    previewToken?: string,
    cache: boolean = true,
    slot?: GraphSlot,
    stored: boolean = false,
  ): Promise<any> {
    return withRequestSpan(
      this.graphUrl,
      this.userAgent,
      cache,
      slot || 'Current',
      !!previewToken,
      authModeFor(this.auth, previewToken),
      this.platform.name,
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
            this.apiKey,
            this.auth,
            previewToken,
            { url: url.toString(), method: 'POST', body },
            this.secrets,
          )),
        };

        if (stored) {
          headers['cg-stored-query'] = 'template';
        }

        if (slot === 'New') {
          headers['cg-query-new'] = 'true';
        }

        const response = await fetch(url, {
          method: 'POST',
          headers,
          body,
          signal: AbortSignal.timeout(this.requestTimeout),
        }).catch(err => {
          if (err instanceof TypeError || err?.name === 'TimeoutError') {
            const optiErr = new OptimizelyGraphError(
              err.name === 'TimeoutError' ?
                `Error when calling \`fetch\`: no response from Graph within ${this.requestTimeout} ms (\`requestTimeout\`). Try again later or raise the timeout.`
              : 'Error when calling `fetch`. Ensure the Graph URL is correct or try again later.',
            );
            optiErr.cause = err;
            // Exception is automatically recorded by createSpan wrapper
            throw optiErr;
          }
          throw err;
        });

        // Record HTTP status code
        span.setAttribute(SemanticAttributes.HTTP_STATUS_CODE, response.status);

        if (!response.ok) {
          const text = await response.text().catch(err => {
            logError('Error reading response text', err as Error, {
              [SemanticAttributes.HTTP_STATUS_CODE]: response.status,
            });
            return response.statusText;
          });

          let json;
          try {
            json = JSON.parse(text);
          } catch (err) {
            // When the response is not JSON
            throw new GraphHttpResponseError(text, {
              status: response.status,
              request: { query, variables },
            });
          }

          if (json.errors) {
            throw new GraphContentResponseError(json.errors, {
              status: response.status,
              request: { query, variables },
            });
          } else {
            throw new GraphHttpResponseError(response.statusText, {
              status: response.status,
              request: { query, variables },
            });
          }
        }

        const json = (await response.json()) as any;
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
  async getContentByPath<T = any>(path: string, options?: GraphGetContentOptions) {
    return operations.getContentByPath<T>(this, path, options);
  }

  async getPreviewContent(params: PreviewParams, options?: GraphGetPreviewOptions) {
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
  async getContent(reference: string | GraphReference, options?: GraphGetItemOptions) {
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
  async getPath(reference: string | GraphReference, options?: GraphGetLinksOptions) {
    return operations.getPath(this, reference, options);
  }

  /**
   * Given the path or reference of a page, get its "items" (i.e. the children pages)
   *
   * Supports both URL path (string) and GraphReference formats:
   * - String: URL path like `/blog`
   * - GraphReference: Object like `{ key: '880777d5a2824399b07e93e3ca70668e', locale: 'en' }`
   * - String format: `graph://Page/880777d5a2824399b07e93e3ca70668e?loc=en`
   *
   * @param input - URL path string or GraphReference object/string
   * @param options - Optional host, locales filters, and orderBy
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
   * // With orderBy
   * const items = await client.getItems('/blog', {
   *   orderBy: { _metadata: { sortOrder: 'ASC' } },
   * });
   * ```
   */
  async getItems(reference: string | GraphReference, options?: GraphGetItemsOptions) {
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
export function getGraphConfig(): GraphOptions | null {
  return globalGraphConfig;
}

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
}: GraphOptions & { telemetry?: TelemetryOptions }) {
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
