/**
 * Collecting {@linkcode ValidationError}s while walking content data.
 *
 * @module
 */
import type { ValidationError } from './toSchema.js';

/** Where errors are collected, and the path they are reported under. */
export type ErrorSink = { path: string[]; errors: ValidationError[] };

export type RecordValue = Record<string, unknown>;

/** The same sink, one level deeper. */
export const at = <TSink extends ErrorSink>(sink: TSink, key: string): TSink => ({
  ...sink,
  path: [...sink.path, key],
});

/** Records an error at the sink's path. */
export const addError = (
  sink: ErrorSink,
  { message, expected, received }: Omit<ValidationError, 'path'>,
): void => {
  sink.errors.push({
    path: sink.path,
    message,
    ...(expected !== undefined && { expected }),
    ...(received !== undefined && { received }),
  });
};

/** Records an error that has only a message. */
export const report = (sink: ErrorSink, message: string): void =>
  addError(sink, { message });

/** `typeof`, but telling `null` and arrays apart. */
export function typeOf(value: unknown): string {
  if (value === null) return 'null';
  if (Array.isArray(value)) return 'array';
  return typeof value;
}

/** Reports `value` as not of the `expected` type. `label` names it in the message when it reads differently. */
export const mismatch = (
  sink: ErrorSink,
  value: unknown,
  { expected, label = expected }: { expected: string; label?: string },
): void =>
  addError(sink, {
    message: `Expected ${label}, received ${typeOf(value)}`,
    expected,
    received: typeOf(value),
  });

/** Whether `value` is a non-null object. */
export const isRecord = (value: unknown): value is RecordValue =>
  typeof value === 'object' && value !== null;

/** Reports a non-object `value`, naming it `${label} object`. */
export const expectObject = (
  value: unknown,
  label: string,
  sink: ErrorSink,
): value is RecordValue => {
  if (isRecord(value)) return true;
  mismatch(sink, value, { expected: 'object', label: `${label} object` });
  return false;
};

/** Reports a required field that is not a string. */
export const expectString = (record: RecordValue, key: string, sink: ErrorSink): void => {
  if (typeof record[key] === 'string') return;
  addError(at(sink, key), {
    message: `Expected string`,
    expected: 'string',
    received: typeOf(record[key]),
  });
};
