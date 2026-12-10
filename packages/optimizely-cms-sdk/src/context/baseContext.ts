/**
 * Context data shape stored per request.
 * Used for preview mode, localization, and other request-specific data.
 */
export type ContextData = {
  version?: string;
  type?: string;
  currentContent?: unknown;
  previewToken?: string;
  /** The token media URLs carry. Set only with `GraphGetPreviewOptions.forceMediaToken`. */
  mediaToken?: string;
  mode?: string;
  locale?: string;
  key?: string;
};

/**
 * Context Adapter interface defining the contract for framework-specific context storage.
 *
 * Different frameworks should implement this shape (typically as static methods) to provide
 * their own storage mechanisms:
 * - React: Uses React.cache() for direct request-scoped storage
 * - Vue: Can use Composition API or AsyncLocalStorage-based solution
 * - Svelte: Can use context API or other Svelte-specific mechanism
 */
export type ContextAdapter = {
  /**
   * Initialize a new request context.
   * Should generate and store a unique identifier for this request internally,
   * if the adapter implementation uses one.
   */
  initializeContext(): void;

  /**
   * Get context data for the current request.
   *
   * @returns Context data for the current request, or undefined if no context exists
   */
  getData(): ContextData | undefined;

  /**
   * Set/merge context data for the current request.
   * Should merge the provided data with existing context.
   *
   * @param value - Partial context data to merge into the current context
   */
  setData(value: Partial<ContextData>): void;

  /**
   * Set a specific piece of context data by key.
   *
   * @param key - The key to set in the context
   * @param value - The value to set for the specified key
   */
  set<TKey extends keyof ContextData>(key: TKey, value: ContextData[TKey]): void;

  /**
   * Get a specific piece of context data by key.
   *
   * @param key - The key to retrieve from the context
   * @returns The value for the specified key, or undefined if not found
   */
  get<TKey extends keyof ContextData>(key: TKey): ContextData[TKey] | undefined;

  /**
   * Clear context data for the current request.
   * Optional method for explicit cleanup.
   */
  clear?(): void;
};
