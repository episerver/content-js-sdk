import { cache } from 'react';
import type { ContextData, ContextAdapter } from '../../context/baseContext.js';

// Module-level cache - React.cache() ensures this is request-scoped in server components
// All calls within the same request share this cached data
const getContextData = cache((): ContextData => ({}));

function clearContextData(): void {
  const data = getContextData();
  for (const key of Object.keys(data)) delete data[key as keyof ContextData];
}

/**
 * React Context Adapter using React.cache() for request-scoped storage.
 *
 * This adapter is designed for React Server Components and provides
 * automatic request isolation through React's cache mechanism.
 * All static methods operate on the same cached data within a request.
 */
export class ReactContextAdapter implements ContextAdapter {
  /**
   * Initialize context (clears existing data)
   */
  initializeContext(): void {
    clearContextData();
  }

  /**
   * Set a specific piece of context data by key
   */
  set<TKey extends keyof ContextData>(key: TKey, value: ContextData[TKey]): void {
    getContextData()[key] = value;
  }

  /**
   * Get a specific piece of context data by key
   */
  get<TKey extends keyof ContextData>(key: TKey): ContextData[TKey] | undefined {
    return getContextData()[key];
  }

  /**
   * Get all context data
   */
  getData(): ContextData | undefined {
    return getContextData();
  }

  /**
   * Set/merge context data
   */
  setData(value: Partial<ContextData>): void {
    Object.assign(getContextData(), value);
  }

  /**
   * Clear all context data
   */
  clear(): void {
    clearContextData();
  }
}
