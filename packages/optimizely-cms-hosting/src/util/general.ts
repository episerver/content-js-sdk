import { OptimizelyHostingError } from '../error.js';

const LOG_PREFIX = '[cms-hosting]';

/** Milliseconds in a second. */
export const MS_PER_SECOND = 1000;

const write = (level: 'info' | 'warn' | 'error') => (message: string, error?: unknown) =>
  error === undefined ?
    console[level](`${LOG_PREFIX} ${message}`)
  : console[level](
      `${LOG_PREFIX} ${message}:`,
      error instanceof Error ? error.message : String(error),
    );

/** Package logger: prefixes each message and prints only the message of an optional error. */
export const log = { info: write('info'), warn: write('warn'), error: write('error') };

type Tagged =
  | { $type: 'Buffer'; base64: string }
  | { $type: 'Map'; entries: Array<[unknown, unknown]> };

// A function, not an arrow: `this[key]` is the value before Buffer's toJSON ran
function replacer(this: Record<string, unknown>, key: string, value: unknown) {
  const original = this[key];

  if (Buffer.isBuffer(original)) {
    return { $type: 'Buffer', base64: original.toString('base64') };
  }
  if (original instanceof Map) return { $type: 'Map', entries: [...original] };
  return value;
}

const isTagged = (value: unknown): value is Tagged =>
  typeof value === 'object' && value !== null && '$type' in value;

function reviver(_: string, value: unknown) {
  if (!isTagged(value)) return value;
  if (value.$type === 'Buffer') return Buffer.from(value.base64, 'base64');
  if (value.$type === 'Map') return new Map(value.entries);
  return value;
}

/** `JSON.stringify` that keeps Buffers and Maps, which Next.js puts in cached pages. */
export const serialize = (value: unknown): string => JSON.stringify(value, replacer);

/** Parses the output of `serialize`, restoring Buffers and Maps. */
export const deserialize = (raw: string): unknown => JSON.parse(raw, reviver);

/** The items in their first-seen order, without duplicates. */
export const unique = <T>(items: T[]): T[] => [...new Set(items)];

/** A URL path without trailing slashes, `/` for the root. */
export const normalizePath = (path: string): string => path.replace(/\/+$/, '') || '/';

/** The normalized path of a path or absolute URL: `/en/news` for `en/news/` or `https://site/en/news`. */
export const toPath = (value: string): string =>
  normalizePath(
    URL.canParse(value) ? new URL(value).pathname : `/${value.replace(/^\/+/, '')}`,
  );

/**
 * Compares a secret in time that does not depend on where the strings differ.
 * Plain JS rather than node:crypto, so it also runs in the Next.js Edge runtime.
 */
export const secretsMatch = (provided: string, expected: string): boolean =>
  provided.length === expected.length &&
  Array.from(
    { length: expected.length },
    (_, index) => provided.charCodeAt(index) ^ expected.charCodeAt(index),
  ).reduce((difference, bits) => difference | bits, 0) === 0;

/**
 * Rejects with "`operation` timed out after Ns" when `promise` has not settled
 * within `ms`. Does not keep the process alive.
 */
export const withTimeout = <T>(
  promise: Promise<T>,
  ms: number,
  operation: string,
): Promise<T> =>
  Promise.race([
    promise,
    new Promise<never>((_, reject) =>
      setTimeout(
        () =>
          reject(
            new OptimizelyHostingError(
              `${operation} timed out after ${ms / MS_PER_SECOND}s`,
            ),
          ),
        ms,
      ).unref(),
    ),
  ]);
