import { describe, expect, it } from 'vitest';
import { extractAnnotations } from '../contentToAnnotations.js';
import { HeroComponentType, BannerComponentType } from '../../__test__/fixtures.js';
import type { AnyContentType } from '../../service/utils.js';

const withAnnotations = (
  base: AnyContentType,
  annotations: AnyContentType['annotations'],
): AnyContentType => ({ ...base, annotations });

describe('extractAnnotations', () => {
  it('gives nothing for content types without annotations', () => {
    expect(extractAnnotations([HeroComponentType, BannerComponentType])).toEqual([]);
  });

  it('turns labels into URIs in the order written: role, intent, then contentType', () => {
    const [declaration] = extractAnnotations([
      withAnnotations(HeroComponentType, {
        instructions: 'Use at the top of a page',
        labels: {
          role: 'hero',
          intent: ['introduce', 'convert'],
          contentType: ['heading', 'image'],
        },
      }),
    ]);

    expect(declaration).toEqual({
      target: 'cms://contentType/HeroComponent',
      patch: {
        instructions: 'Use at the top of a page',
        labels: [
          'ads://label/role/hero',
          'ads://label/intent/introduce',
          'ads://label/intent/convert',
          'ads://label/contentType/heading',
          'ads://label/contentType/image',
        ],
      },
    });
  });

  it('leaves out the field that is not declared', () => {
    const [instructionsOnly, labelsOnly] = extractAnnotations([
      withAnnotations(HeroComponentType, { instructions: 'x' }),
      withAnnotations(BannerComponentType, {
        labels: { role: 'block', intent: ['any'], contentType: ['none'] },
      }),
    ]);

    expect(instructionsOnly.patch).toEqual({ instructions: 'x' });
    expect(labelsOnly.patch).toEqual({
      labels: [
        'ads://label/role/block',
        'ads://label/intent/any',
        'ads://label/contentType/none',
      ],
    });
  });

  it('sends nothing for empty or blank annotations, so nothing is cleared', () => {
    expect(
      extractAnnotations([
        withAnnotations(HeroComponentType, {}),
        withAnnotations(BannerComponentType, { instructions: '   ' }),
      ]),
    ).toEqual([]);
  });

  it('does not crash on a JS config that misses a label axis', () => {
    const [{ patch }] = extractAnnotations([
      withAnnotations(HeroComponentType, { labels: { role: 'hero' } } as never),
    ]);

    expect(patch.labels).toEqual(['ads://label/role/hero']);
  });

  it('keeps the first of duplicate keys', () => {
    const result = extractAnnotations([
      withAnnotations(HeroComponentType, { instructions: 'first' }),
      withAnnotations(HeroComponentType, { instructions: 'second' }),
    ]);

    expect(result).toHaveLength(1);
    expect(result[0].patch.instructions).toBe('first');
  });
});
