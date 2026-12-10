import type { AnyContentType, ContentType } from '../model/contentTypes.js';
import type { ContentProps } from '../infer.js';
import { validateContentData } from './validators.js';

/**
 * Options for schema validation.
 *
 * @property strict - When true, rejects any properties not defined in the content type.
 *   Default is false (passthrough mode), which allows extra properties.
 */
export type SchemaOptions = {
  strict?: boolean;
};

/**
 * Describes a single validation error.
 *
 * @property path - The property path where the error occurred, e.g. `['p_xhtml', 'html']`.
 * @property message - A human-readable description of the error.
 * @property expected - The expected type or value (e.g. `'string'`).
 * @property received - The actual type or value that was found (e.g. `'number'`).
 */
export type ValidationError = {
  path: string[];
  message: string;
  expected?: string;
  received?: string;
};

export type ParseSuccess<T> = { success: true; data: T };
export type ParseFailure = { success: false; errors: ValidationError[] };
export type ParseResult<T> = ParseSuccess<T> | ParseFailure;

/**
 * Error thrown by {@link Schema.parse} when validation fails.
 * Contains the full list of {@link ValidationError}s.
 */
export class SchemaValidationError extends Error {
  readonly errors: ValidationError[];

  constructor(errors: ValidationError[]) {
    super(
      `Validation failed with ${errors.length} error(s):\n${errors.map(e => `  [${e.path.join('.')}] ${e.message}`).join('\n')}`,
    );
    this.name = 'SchemaValidationError';
    this.errors = errors;
  }
}

/**
 * A validation schema generated from a content type definition.
 *
 * Provides two methods to validate data:
 * - {@link parse} — returns the validated data or throws {@link SchemaValidationError}.
 * - {@link safeParse} — returns a result object, never throws.
 *
 * @typeParam T - The inferred data shape of the content type (via {@link ContentProps}).
 */
export class Schema<T = unknown> {
  private readonly validate: (data: unknown) => ValidationError[];

  constructor(validate: (data: unknown) => ValidationError[]) {
    this.validate = validate;
  }

  /**
   * Validates the data and returns it as type `T`.
   * Throws {@link SchemaValidationError} if validation fails.
   *
   * @example
   * ```ts
   * try {
   *   const page = schema.parse(data);
   *   console.log(page.p_string);
   * } catch (err) {
   *   if (err instanceof SchemaValidationError) {
   *     console.error(err.errors);
   *   }
   * }
   * ```
   */
  parse(data: unknown): T {
    const errors = this.validate(data);
    if (errors.length > 0) throw new SchemaValidationError(errors);
    return data as T;
  }

  /**
   * Validates the data and returns a result object. Never throws.
   *
   * @returns `{ success: true, data: T }` on success,
   *   or `{ success: false, errors: ValidationError[] }` on failure.
   *
   * @example
   * ```ts
   * const result = schema.safeParse(data);
   * if (result.success) {
   *   console.log(result.data.p_string);
   * } else {
   *   result.errors.forEach(e => console.error(e.message));
   * }
   * ```
   */
  safeParse(data: unknown): ParseResult<T> {
    const errors = this.validate(data);
    if (errors.length > 0) return { success: false, errors };
    return { success: true, data: data as T };
  }
}

/**
 * Generates a validation schema from a content type definition.
 *
 * The schema validates the structural correctness of content data (e.g. a GraphQL response)
 * against the content type's property definitions. It checks:
 * - **Type correctness** — each property value matches its expected type.
 * - **Constraints** — `minimum`/`maximum`, `minLength`/`maxLength`, `pattern`, `enum`,
 *   `minItems`/`maxItems`.
 * - **Nested structures** — richText, contentReference, component, array, and experience
 *   composition nodes are validated recursively.
 *
 * Base-level fields (`_id`, `__typename`, `_metadata`) are required.
 * Top-level content properties are optional (null/undefined values are skipped).
 * Sub-fields within complex properties (e.g. `html`/`json` in richText, `key` in
 * contentReference) are also optional — validated only when present and non-null.
 *
 * @param contentType - The content type definition or a registered {@link ContentType}.
 * @param options - Optional settings. Use `{ strict: true }` to reject properties
 *   not defined in the content type.
 * @returns A {@link Schema} instance with `parse()` and `safeParse()` methods.
 *
 * @example
 * ```ts
 * import { toSchema } from '@optimizely/cms-sdk/schema';
 * import { BlogPageCT } from './content-types/BlogPageCT';
 *
 * const schema = toSchema(BlogPageCT);
 *
 * // safeParse — returns a result object, never throws
 * const result = schema.safeParse(graphqlResponse);
 * if (result.success) {
 *   console.log(result.data.title);
 * }
 *
 * // parse — throws SchemaValidationError on failure
 * const page = schema.parse(graphqlResponse);
 *
 * // strict mode — rejects extra properties not in the content type
 * const strictSchema = toSchema(BlogPageCT, { strict: true });
 * ```
 */
export const toSchema = <T extends AnyContentType>(
  contentType: T | ContentType<T>,
  options?: SchemaOptions,
): Schema<ContentProps<T>> =>
  new Schema<ContentProps<T>>(data =>
    validateContentData(data, contentType as AnyContentType, {
      isStrict: options?.strict ?? false,
    }),
  );
