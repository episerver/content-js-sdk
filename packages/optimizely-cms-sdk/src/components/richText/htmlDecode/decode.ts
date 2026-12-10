/**
 * HTML entity decoder
 */

import { bodyRegExps, namedReferences } from './entities.js';

export type Level = 'xml' | 'html4' | 'html5' | 'all';
export type DecodeScope = 'strict' | 'body' | 'attribute';

export type DecodeOptions = {
  level?: Level;
  scope?: DecodeScope;
};

const REPLACEMENT_CHAR_CODE = 0xfffd;
const MAX_BMP_CODE_POINT = 0xffff;
const MAX_CODE_POINT = 0x10ffff;
const HEX_RADIX = 16;

const numericEntityRegExp = /^&#(?:[xX]([\da-fA-F]+)|(\d+))/;

// Maps legacy Windows-1252 code points to correct Unicode values
const numericUnicodeMap: Record<number, number> = {
  0: 65533,
  128: 8364,
  130: 8218,
  131: 402,
  132: 8222,
  133: 8230,
  134: 8224,
  135: 8225,
  136: 710,
  137: 8240,
  138: 352,
  139: 8249,
  140: 338,
  142: 381,
  145: 8216,
  146: 8217,
  147: 8220,
  148: 8221,
  149: 8226,
  150: 8211,
  151: 8212,
  152: 732,
  153: 8482,
  154: 353,
  155: 8250,
  156: 339,
  158: 382,
  159: 376,
};

const allNamedReferences = {
  ...namedReferences,
  all: namedReferences.html5,
};

// Regular expressions for matching entities in different contexts
const strict = /&(?:#\d+|#[xX][\da-fA-F]+|[0-9a-zA-Z]+);/g;
// Matches entities in body text, allowing for missing semicolons in some cases
const attribute = /&(?:#\d+|#[xX][\da-fA-F]+|[0-9a-zA-Z]+)[;=]?/g;

const baseDecodeRegExps: Record<Exclude<Level, 'all'>, Record<DecodeScope, RegExp>> = {
  xml: {
    strict,
    attribute,
    body: bodyRegExps.xml,
  },
  html4: {
    strict,
    attribute,
    body: bodyRegExps.html4,
  },
  html5: {
    strict,
    attribute,
    body: bodyRegExps.html5,
  },
};

const decodeRegExps: Record<Level, Record<DecodeScope, RegExp>> = {
  ...baseDecodeRegExps,
  all: baseDecodeRegExps.html5,
};

const outOfBoundsChar = String.fromCharCode(REPLACEMENT_CHAR_CODE);

const defaultDecodeOptions: DecodeOptions = {
  scope: 'body',
  level: 'all',
};

type EntityContext = {
  references: Record<string, string>;
  isAttribute: boolean;
  isStrict: boolean;
};

// NaN (no digits) falls through to fromCharCode, as parseInt did before
function parseNumericEntity(entity: string): number {
  const [, hex, decimal] = numericEntityRegExp.exec(entity) ?? [];

  return hex === undefined ? Number(decimal) : parseInt(hex, HEX_RADIX);
}

function decodeNumericEntity(entity: string): string {
  const code = parseNumericEntity(entity);

  if (code >= MAX_CODE_POINT) return outOfBoundsChar;
  if (code > MAX_BMP_CODE_POINT) return String.fromCodePoint(code);

  return String.fromCharCode(numericUnicodeMap[code] ?? code);
}

function getDecodedEntity(
  entity: string,
  { references, isAttribute, isStrict }: EntityContext,
): string {
  const lastChar = entity[entity.length - 1];

  if (isAttribute && lastChar === '=') return entity;
  if (isStrict && lastChar !== ';') return entity;
  if (references[entity]) return references[entity];
  if (entity.startsWith('&#')) return decodeNumericEntity(entity);

  return entity;
}

/** Decodes all HTML entities in text */
export function decode(
  text: string | undefined | null,
  {
    level = 'all',
    scope = level === 'xml' ? 'strict' : 'body',
  }: DecodeOptions = defaultDecodeOptions,
): string {
  if (!text) return '';

  const context: EntityContext = {
    references: allNamedReferences[level].entities,
    isAttribute: scope === 'attribute',
    isStrict: scope === 'strict',
  };

  return text.replace(decodeRegExps[level][scope], entity =>
    getDecodedEntity(entity, context),
  );
}
