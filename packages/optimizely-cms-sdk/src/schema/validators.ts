/**
 * The per-property checks behind {@linkcode toSchema}.
 *
 * @module
 */
import type { AnyContentType } from '../model/contentTypes.js';
import type {
  AnyProperty,
  ArrayItems,
  ArrayProperty,
  FloatProperty,
  IntegerProperty,
  StringProperty,
} from '../model/properties.js';
import { getContentType } from '../model/contentTypeRegistry.js';
import type { ValidationError } from './toSchema.js';
import {
  addError,
  at,
  expectObject,
  expectString,
  isRecord,
  mismatch,
  report,
  type ErrorSink,
  type RecordValue,
} from './errorSink.js';

/** Component keys already validated on this branch, so recursive types terminate. */
type ValidationContext = ErrorSink & { visited: Set<string> };

/** Sub-fields are optional: checked only when present and non-null. */
const validateOptionalField = (
  record: RecordValue,
  field: { key: string; type: 'string' | 'object' },
  sink: ErrorSink,
): void => {
  const value = record[field.key];
  if (value == null || typeof value === field.type) return;
  mismatch(at(sink, field.key), value, {
    expected: field.type,
    label: `${field.type} or null`,
  });
};

const validateEnum = <TValue>(
  value: TValue,
  choices: Array<{ value: TValue }>,
  { sink, quote = '' }: { sink: ErrorSink; quote?: string },
): void => {
  const allowed = choices.map(it => it.value);
  if (allowed.includes(value)) return;
  report(
    sink,
    `Value ${quote}${String(value)}${quote} is not in enum [${allowed.join(', ')}]`,
  );
};

function validateString(value: unknown, property: StringProperty, sink: ErrorSink): void {
  if (typeof value !== 'string') return mismatch(sink, value, { expected: 'string' });
  if (property.enum?.length) {
    return validateEnum(value, property.enum, { sink, quote: '"' });
  }

  const { minLength, maxLength, pattern } = property;
  if (minLength !== undefined && value.length < minLength) {
    report(sink, `String must be at least ${minLength} characters`);
  }
  if (maxLength !== undefined && value.length > maxLength) {
    report(sink, `String must be at most ${maxLength} characters`);
  }
  if (pattern && !new RegExp(pattern).test(value)) {
    report(sink, `String does not match pattern ${pattern}`);
  }
}

/** Enum, then `minimum`/`maximum`, shared by integer and float properties. */
function validateNumberConstraints(
  value: number,
  property: IntegerProperty | FloatProperty,
  sink: ErrorSink,
): void {
  if (property.enum?.length) return validateEnum(value, property.enum, { sink });

  const { minimum, maximum } = property;
  if (minimum !== undefined && value < minimum) {
    report(sink, `Value must be >= ${minimum}`);
  }
  if (maximum !== undefined && value > maximum) {
    report(sink, `Value must be <= ${maximum}`);
  }
}

function validateInteger(
  value: unknown,
  property: IntegerProperty,
  sink: ErrorSink,
): void {
  if (typeof value !== 'number') return mismatch(sink, value, { expected: 'integer' });
  if (!Number.isInteger(value)) {
    return addError(sink, {
      message: `Expected integer, received float`,
      expected: 'integer',
      received: 'float',
    });
  }
  validateNumberConstraints(value, property, sink);
}

function validateFloat(value: unknown, property: FloatProperty, sink: ErrorSink): void {
  if (typeof value !== 'number') return mismatch(sink, value, { expected: 'number' });
  validateNumberConstraints(value, property, sink);
}

function validateRichText(value: unknown, sink: ErrorSink): void {
  if (!expectObject(value, 'richText', sink)) return;
  validateOptionalField(value, { key: 'html', type: 'string' }, sink);
  validateOptionalField(value, { key: 'json', type: 'object' }, sink);
}

function validateContentReference(value: unknown, sink: ErrorSink): void {
  if (!expectObject(value, 'contentReference', sink)) return;
  validateOptionalField(value, { key: 'key', type: 'string' }, sink);
}

function validateContent(value: unknown, sink: ErrorSink): void {
  if (!expectObject(value, 'content', sink)) return;
  validateOptionalField(value, { key: '__typename', type: 'string' }, sink);
  validateOptionalField(value, { key: '__viewname', type: 'string' }, sink);
}

function validateComponent(
  value: unknown,
  contentType: AnyContentType,
  context: ValidationContext,
): void {
  if (!expectObject(value, 'component', context)) return;
  if (context.visited.has(contentType.key)) return;
  context.visited.add(contentType.key);

  for (const [key, prop] of Object.entries(contentType.properties ?? {})) {
    if (prop.indexingType === 'disabled' || value[key] == null) continue;
    validateProperty(value[key], prop, at(context, key));
  }
}

function validateArray(
  value: unknown,
  property: ArrayProperty<ArrayItems>,
  context: ValidationContext,
): void {
  if (!Array.isArray(value)) return mismatch(context, value, { expected: 'array' });

  const { minItems, maxItems } = property;
  if (minItems !== undefined && value.length < minItems) {
    report(context, `Array must have at least ${minItems} items`);
  }
  if (maxItems !== undefined && value.length > maxItems) {
    report(context, `Array must have at most ${maxItems} items`);
  }
  for (const [index, item] of value.entries()) {
    validateProperty(item, property.items, at(context, String(index)));
  }
}

function validateComponentProperty(
  value: unknown,
  contentType: AnyContentType | string,
  context: ValidationContext,
): void {
  const resolved =
    typeof contentType === 'string' ? getContentType(contentType) : contentType;
  if (resolved && 'baseType' in resolved && resolved.baseType) {
    validateComponent(value, resolved as AnyContentType, {
      ...context,
      visited: new Set(context.visited),
    });
  }
}

/** `null` and `undefined` always pass. */
function validateProperty(
  value: unknown,
  property: AnyProperty,
  context: ValidationContext,
): void {
  if (value == null) return;

  switch (property.type) {
    case 'string':
      return validateString(value, property, context);
    case 'boolean':
      if (typeof value !== 'boolean') mismatch(context, value, { expected: 'boolean' });
      return;
    case 'integer':
      return validateInteger(value, property, context);
    case 'float':
      return validateFloat(value, property, context);
    case 'dateTime':
      if (typeof value !== 'string') {
        mismatch(context, value, { expected: 'string', label: 'dateTime string' });
      }
      return;
    case 'binary':
    case 'json':
      return;
    case 'richText':
      return validateRichText(value, context);
    case 'url':
    case 'link':
      expectObject(value, property.type, context);
      return;
    case 'contentReference':
      return validateContentReference(value, context);
    case 'content':
      return validateContent(value, context);
    case 'component':
      return validateComponentProperty(value, property.contentType, context);
    case 'array':
      return validateArray(value, property, context);
    default:
      return;
  }
}

function validateChildNodes(record: RecordValue, sink: ErrorSink): void {
  if (!Array.isArray(record.nodes)) return;

  for (const [index, node] of record.nodes.entries()) {
    validateExperienceNode(node, at(at(sink, 'nodes'), String(index)));
  }
}

function validateExperienceNode(value: unknown, sink: ErrorSink): void {
  if (!isRecord(value)) {
    return mismatch(sink, value, { expected: 'object', label: 'composition node' });
  }
  expectString(value, '__typename', sink);
  expectString(value, 'key', sink);
  expectString(value, 'nodeType', sink);
  validateChildNodes(value, sink);
}

/** `_id`, `__typename` and `_metadata` are required on every content item. */
function validateBase(data: unknown, sink: ErrorSink): data is RecordValue {
  if (!isRecord(data)) {
    mismatch(sink, data, { expected: 'object' });
    return false;
  }
  if (typeof data._id !== 'string') {
    mismatch(at(sink, '_id'), data._id, { expected: 'string' });
  }
  if (typeof data.__typename !== 'string') {
    mismatch(at(sink, '__typename'), data.__typename, { expected: 'string' });
  }
  if (!isRecord(data._metadata)) {
    mismatch(at(sink, '_metadata'), data._metadata, { expected: 'object' });
  }
  return true;
}

const BASE_KEYS = ['_id', '_metadata', '__typename', '__context', '__composition'];

/** Validates the type-specific fields and returns every key the content type defines. */
function validateFields(
  data: RecordValue,
  contentType: AnyContentType,
  sink: ErrorSink,
): Set<string> {
  const knownKeys = new Set(BASE_KEYS);
  const context = { ...sink, visited: new Set([contentType.key]) };

  for (const [key, prop] of Object.entries(contentType.properties ?? {})) {
    if (prop.indexingType === 'disabled') continue;
    knownKeys.add(key);
    if (data[key] != null) validateProperty(data[key], prop, at(context, key));
  }

  if (contentType.baseType === '_experience') {
    knownKeys.add('composition');
    if (data.composition != null) {
      validateExperienceNode(data.composition, at(sink, 'composition'));
    }
  }

  if (contentType.baseType === '_section') {
    knownKeys.add('key');
    knownKeys.add('nodes');
    expectString(data, 'key', sink);
    validateChildNodes(data, sink);
  }

  return knownKeys;
}

/**
 * Validates content data against a content type's definition.
 *
 * @param options.isStrict Also reports properties the content type does not define.
 */
export function validateContentData(
  data: unknown,
  contentType: AnyContentType,
  { isStrict }: { isStrict: boolean },
): ValidationError[] {
  const sink: ErrorSink = { path: [], errors: [] };
  if (!validateBase(data, sink)) return sink.errors;

  const knownKeys = validateFields(data, contentType, sink);

  if (isStrict) {
    for (const key of Object.keys(data).filter(it => !knownKeys.has(it))) {
      addError(at(sink, key), { message: `Unexpected property in strict mode` });
    }
  }

  return sink.errors;
}
