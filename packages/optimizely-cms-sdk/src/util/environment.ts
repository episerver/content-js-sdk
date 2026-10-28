/** Whether the code runs in the development environment */
export const isDev = (): boolean =>
  typeof process !== 'undefined' && process.env?.NODE_ENV === 'development';

/**
 * An environment variable, or nothing where there is no environment to read
 * from — a browser, or an edge runtime that does not expose one.
 */
export const env = (name: string): string | undefined =>
  typeof process !== 'undefined' ? process.env?.[name] : undefined;
