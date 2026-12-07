import { beforeEach, describe, expect, test } from 'vitest';
import { configureAdapter } from '../../context/config.js';
import type { ContextAdapter } from '../../context/baseContext.js';
import { MemoryAdapter } from '../context/memoryAdapter.js';
import {
  getMarkTag,
  getRichTextElement,
  getRichTextTree,
  isAttributeSet,
  isBooleanAttribute,
  splitAttributes,
  toStyleString,
} from '../richText/attributes.js';

describe('boolean attributes', () => {
  test('recognises boolean attributes in any casing', () => {
    expect(isBooleanAttribute('autofocus')).toBe(true);
    expect(isBooleanAttribute('readOnly')).toBe(true);
    expect(isBooleanAttribute('placeholder')).toBe(false);
  });

  test('treats presence as true and only the literal "false" as false', () => {
    expect(isAttributeSet('')).toBe(true);
    expect(isAttributeSet('autofocus')).toBe(true);
    expect(isAttributeSet('false')).toBe(false);
    expect(isAttributeSet(false)).toBe(false);
    expect(isAttributeSet(undefined)).toBe(false);
  });

  test('takes a real boolean as is and treats null as absent', () => {
    expect(isAttributeSet(true)).toBe(true);
    expect(isAttributeSet(null)).toBe(false);
  });
});

describe('getRichTextTree', () => {
  const document = {
    type: 'richText' as const,
    children: [{ type: 'paragraph', children: [{ text: 'a &amp; b', bold: true }] }],
  };

  test('builds the tree from the document or its JSON string, decoding entities', () => {
    const expected = [
      {
        type: 'element',
        elementType: 'paragraph',
        children: [{ type: 'text', content: 'a & b', marks: ['bold'] }],
      },
    ];

    expect(getRichTextTree(document)).toMatchObject(expected);
    expect(getRichTextTree(JSON.stringify(document))).toMatchObject(expected);
  });

  test('entity decoding can be turned off', () => {
    expect(getRichTextTree(document, { decodeHtmlEntities: false })).toMatchObject([
      { children: [{ content: 'a &amp; b' }] },
    ]);
  });

  test('invalid JSON, a missing document and one without children give an empty tree', () => {
    expect(getRichTextTree('{"type": "richText", ')).toEqual([]);
    expect(getRichTextTree(null as never)).toEqual([]);
    expect(getRichTextTree(undefined)).toEqual([]);
    expect(getRichTextTree({ type: 'richText' } as never)).toEqual([]);
  });
});

describe('splitAttributes', () => {
  test('CSS keys move to camelCased styles, the rest stay attributes', () => {
    expect(splitAttributes({ 'font-size': '14px', class: 'lead', id: 'x' })).toEqual({
      attributes: { class: 'lead', id: 'x' },
      style: { fontSize: '14px' },
    });
  });

  test('dual-purpose keys are attributes only on the elements that take them', () => {
    expect(splitAttributes({ width: '100' }, 'img')).toEqual({
      attributes: { width: '100' },
      style: {},
    });
    expect(splitAttributes({ width: '100px' }, 'div')).toEqual({
      attributes: {},
      style: { width: '100px' },
    });
  });

  test('border is an attribute on a table and a style elsewhere', () => {
    expect(splitAttributes({ border: '1' }, 'table')).toEqual({
      attributes: { border: '1' },
      style: {},
    });
    expect(splitAttributes({ border: '1px solid' }, 'p')).toEqual({
      attributes: {},
      style: { border: '1px solid' },
    });
  });

  test('malformed declarations in a style string are skipped', () => {
    expect(
      splitAttributes({
        style: 'color red; : 0; margin:; ;padding: 1px; background-color: #fff',
      }).style,
    ).toEqual({
      padding: '1px',
      backgroundColor: '#fff',
    });
  });

  test('a style that is not a string stays an attribute', () => {
    expect(splitAttributes({ style: { color: 'red' } })).toEqual({
      attributes: { style: { color: 'red' } },
      style: {},
    });
  });

  test('old shorthand keys resolve to their text- property', () => {
    expect(splitAttributes({ decoration: 'underline' }).style).toEqual({
      textDecoration: 'underline',
    });
  });

  test('a style string is parsed, and later CSS keys override it', () => {
    expect(
      splitAttributes({ style: 'color: red; margin: 0', color: 'blue' }).style,
    ).toEqual({
      color: 'blue',
      margin: '0',
    });
  });
});

describe('getRichTextElement', () => {
  const element = (elementType: string, attributes: Record<string, unknown> = {}) =>
    getRichTextElement({ type: 'element', elementType, attributes });

  test('the tag comes from the element type, case-insensitively', () => {
    expect(element('Heading-One', { 'text-align': 'center' })).toEqual({
      tag: 'h1',
      selfClosing: false,
      attributes: {},
      style: { textAlign: 'center' },
    });
  });

  test('an unknown element type renders as a span', () => {
    expect(element('mystery').tag).toBe('span');
  });

  test('void elements are reported as self-closing', () => {
    expect(
      ['image', 'br', 'wbr', 'input'].map(type => element(type).selfClosing),
    ).toEqual([true, true, true, true]);
  });

  test('an image keeps its source and dimension attributes', () => {
    expect(
      element('image', { src: '/a.png', alt: 'A', width: '100' }).attributes,
    ).toMatchObject({
      src: '/a.png',
      alt: 'A',
      width: '100',
    });
  });

  test('an image source is left alone when no context adapter is configured', () => {
    configureAdapter(null as unknown as ContextAdapter);

    expect(element('image', { src: '/a.png' }).attributes.src).toBe('/a.png');
  });

  describe('in preview', () => {
    let adapter: MemoryAdapter;

    beforeEach(() => {
      adapter = new MemoryAdapter();
      adapter.set('previewToken', 'token');
      configureAdapter(adapter);
    });

    test('an image source is left alone unless the preview opted in', () => {
      expect(element('image', { src: '/a.png' }).attributes.src).toBe('/a.png');
    });

    test('an image source gets the preview token when the preview opted in', () => {
      adapter.set('mediaToken', 'token');

      expect(element('image', { src: '/a.png' }).attributes.src).toBe(
        '/a.png?preview_token=token',
      );
    });

    test('an image without a source gets none', () => {
      expect(element('image', { alt: 'A' }).attributes).not.toHaveProperty('src');
    });
  });
});

describe('getMarkTag', () => {
  test('known marks map to their tag case-insensitively, unknown ones to span', () => {
    expect(['bold', 'Italic', 'glow'].map(getMarkTag)).toEqual(['strong', 'em', 'span']);
  });
});

describe('toStyleString', () => {
  test('styles are written as kebab-cased declarations', () => {
    expect(toStyleString({ fontSize: '14px', color: 'red' })).toBe(
      'font-size: 14px; color: red',
    );
  });

  test('an empty style gives no string', () => {
    expect(toStyleString({})).toBeUndefined();
  });
});
