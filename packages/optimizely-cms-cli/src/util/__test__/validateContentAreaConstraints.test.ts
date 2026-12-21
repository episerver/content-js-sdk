import { describe, it, expect } from 'vitest';
import { validateContentAreaConstraints } from '../mapping.js';
import { contentType } from '@optimizely/cms-sdk';

describe('validateContentAreaConstraints', () => {
  it('should return errors for content properties without any type constraints', () => {
    const types = [
      contentType({
        key: 'PageType',
        baseType: '_page',
        displayName: 'Page',
        properties: {
          mainContent: { type: 'content' } as never,
        },
      }),
    ];

    const { errors } = validateContentAreaConstraints(types);
    expect(errors).toHaveLength(1);
    expect(errors[0]).toContain('PageType');
    expect(errors[0]).toContain('mainContent');
    expect(errors[0]).toContain('missing type constraints');
  });

  it('should return errors for empty allowedTypes or restrictedTypes', () => {
    const types = [
      contentType({
        key: 'PageType',
        baseType: '_page',
        displayName: 'Page',
        properties: {
          mainContent: {
            type: 'content',
            restrictedTypes: [],
          },
          image: {
            type: 'contentReference',
            allowedTypes: [],
            restrictedTypes: [],
          },
        },
      }),
    ];

    const { errors } = validateContentAreaConstraints(types);
    expect(errors).toHaveLength(2);
    expect(errors[0]).toContain('mainContent');
    expect(errors[0]).toContain('empty type constraints');
    expect(errors[0]).toContain('"restrictedTypes"');
    expect(errors[1]).toContain('"allowedTypes" and "restrictedTypes"');
  });

  it('should return an error for an empty list even when contentType is set', () => {
    const types = [
      contentType({
        key: 'PageType',
        baseType: '_page',
        displayName: 'Page',
        properties: {
          image: {
            type: 'contentReference',
            contentType: 'ImageType',
            allowedTypes: [],
          } as never,
        },
      }),
    ];

    const { errors } = validateContentAreaConstraints(types);
    expect(errors).toHaveLength(1);
    expect(errors[0]).toContain('empty type constraints');
  });

  it('should return no errors when allowedTypes is set', () => {
    const types = [
      contentType({
        key: 'PageType',
        baseType: '_page',
        displayName: 'Page',
        properties: {
          mainContent: {
            type: 'content',
            allowedTypes: ['_component'],
          },
        },
      }),
    ];

    const { errors } = validateContentAreaConstraints(types);
    expect(errors).toHaveLength(0);
  });

  it('should return no errors when an empty list sits next to a non-empty one', () => {
    const types = [
      contentType({
        key: 'HeroSection',
        baseType: '_page',
        displayName: 'Hero',
        properties: {
          video: {
            type: 'contentReference',
            allowedTypes: ['VideoType'],
            restrictedTypes: [],
          } as never,
        },
      }),
    ];

    const { errors } = validateContentAreaConstraints(types);
    expect(errors).toHaveLength(0);
  });

  it('should return no errors when restrictedTypes is set', () => {
    const types = [
      contentType({
        key: 'PageType',
        baseType: '_page',
        displayName: 'Page',
        properties: {
          mainContent: {
            type: 'content',
            restrictedTypes: ['Banner'],
          },
        },
      }),
    ];

    const { errors } = validateContentAreaConstraints(types);
    expect(errors).toHaveLength(0);
  });

  it('should detect unconstrained array items of type content', () => {
    const types = [
      contentType({
        key: 'PageType',
        baseType: '_page',
        displayName: 'Page',
        properties: {
          sections: {
            type: 'array',
            items: { type: 'content' },
          } as never,
        },
      }),
    ];

    const { errors } = validateContentAreaConstraints(types);
    expect(errors).toHaveLength(1);
    expect(errors[0]).toContain('sections');
    expect(errors[0]).toContain('missing type constraints');
  });

  it('should return no errors for content types without properties', () => {
    const types = [
      contentType({
        key: 'EmptyType',
        baseType: '_page',
        displayName: 'Empty',
        properties: {},
      }),
    ];

    const { errors } = validateContentAreaConstraints(types);
    expect(errors).toHaveLength(0);
  });

  it('should return no errors for empty content types array', () => {
    const { errors } = validateContentAreaConstraints([]);
    expect(errors).toHaveLength(0);
  });

  it('should detect multiple violations across multiple content types', () => {
    const types = [
      contentType({
        key: 'PageA',
        baseType: '_page',
        displayName: 'Page A',
        properties: {
          area1: { type: 'content' } as never,
        },
      }),
      contentType({
        key: 'PageB',
        baseType: '_page',
        displayName: 'Page B',
        properties: {
          area2: { type: 'content', restrictedTypes: [] },
        },
      }),
    ];

    const { errors } = validateContentAreaConstraints(types);
    expect(errors).toHaveLength(2);
    expect(errors[0]).toContain('PageA');
    expect(errors[1]).toContain('PageB');
  });

  it('should not report non-content property types', () => {
    const types = [
      contentType({
        key: 'PageType',
        baseType: '_page',
        displayName: 'Page',
        properties: {
          title: { type: 'string' },
          body: { type: 'richText' },
          image: { type: 'contentReference', allowedTypes: ['_image'] },
        },
      }),
    ];

    const { errors } = validateContentAreaConstraints(types);
    expect(errors).toHaveLength(0);
  });

  it('should error for an unconstrained contentReference', () => {
    const types = [
      contentType({
        key: 'PageType',
        baseType: '_page',
        displayName: 'Page',
        properties: {
          image: { type: 'contentReference' } as never,
        },
      }),
    ];

    const { errors } = validateContentAreaConstraints(types);
    expect(errors).toHaveLength(1);
    expect(errors[0]).toContain('image');
    expect(errors[0]).toContain('missing type constraints');
  });

  it('should return no errors when only contentType is set on a contentReference', () => {
    const types = [
      contentType({
        key: 'PageType',
        baseType: '_page',
        displayName: 'Page',
        properties: {
          image: { type: 'contentReference', contentType: 'ImageType' },
        },
      }),
    ];

    const { errors } = validateContentAreaConstraints(types);
    expect(errors).toHaveLength(0);
  });

  it('should error for contentType on content properties and array items', () => {
    const types = [
      contentType({
        key: 'PageType',
        baseType: '_page',
        displayName: 'Page',
        properties: {
          area: { type: 'content', contentType: 'Banner' } as never,
          sections: {
            type: 'array',
            items: { type: 'content', contentType: 'Banner' },
          } as never,
        },
      }),
    ];

    const { errors } = validateContentAreaConstraints(types);
    expect(errors).toHaveLength(2);
    expect(errors[0]).toContain('area');
    expect(errors[0]).toContain('unsupported type constraint');
    expect(errors[1]).toContain('sections');
    expect(errors[1]).toContain('unsupported type constraint');
  });

  it('should not suggest contentType for unconstrained content properties', () => {
    const types = [
      contentType({
        key: 'PageType',
        baseType: '_page',
        displayName: 'Page',
        properties: {
          area: { type: 'content' } as never,
          image: { type: 'contentReference' } as never,
        },
      }),
    ];

    const { errors } = validateContentAreaConstraints(types);
    expect(errors).toHaveLength(2);
    expect(errors[0]).not.toContain('"contentType"');
    expect(errors[1]).toContain('"contentType"');
  });

  it('should error when contentType is combined with allowedTypes or restrictedTypes', () => {
    const types = [
      contentType({
        key: 'PageType',
        baseType: '_page',
        displayName: 'Page',
        properties: {
          image: {
            type: 'contentReference',
            contentType: 'ImageType',
            allowedTypes: ['_image'],
          } as never,
          area: {
            type: 'content',
            contentType: 'Banner',
            restrictedTypes: ['Hero'],
          } as never,
        },
      }),
    ];

    const { errors } = validateContentAreaConstraints(types);
    expect(errors).toHaveLength(2);
    expect(errors[0]).toContain('image');
    expect(errors[0]).toContain('conflicting type constraints');
    expect(errors[1]).toContain('area');
    expect(errors[1]).toContain('unsupported type constraint');
  });

  it('should error for contentReference array items combining contentType with allowedTypes', () => {
    const types = [
      contentType({
        key: 'PageType',
        baseType: '_page',
        displayName: 'Page',
        properties: {
          sections: {
            type: 'array',
            items: {
              type: 'contentReference',
              contentType: 'ImageType',
              allowedTypes: ['_image'],
            },
          } as never,
        },
      }),
    ];

    const { errors } = validateContentAreaConstraints(types);
    expect(errors).toHaveLength(1);
    expect(errors[0]).toContain('sections');
    expect(errors[0]).toContain('conflicting type constraints');
  });

  it('should catch duplicates that only differ after key normalisation', () => {
    const types = [
      contentType({
        key: 'PageType',
        baseType: '_page',
        displayName: 'Page',
        properties: {
          mainContent: {
            type: 'content',
            allowedTypes: ['_self', 'PageType', ' Teaser', 'Teaser '],
          },
        },
      }),
    ];

    const { errors } = validateContentAreaConstraints(types);
    expect(errors).toHaveLength(1);
    expect(errors[0]).toContain('"PageType"');
    expect(errors[0]).toContain('"Teaser"');
  });

  it('should return errors for duplicate entries in allowedTypes or restrictedTypes', () => {
    const types = [
      contentType({
        key: 'PageType',
        baseType: '_page',
        displayName: 'Page',
        properties: {
          mainContent: {
            type: 'content',
            allowedTypes: ['Teaser', 'Teaser', 'Hero'],
          },
          sideContent: {
            type: 'content',
            restrictedTypes: ['_image', '_image'],
          },
        },
      }),
    ];

    const { errors } = validateContentAreaConstraints(types);
    expect(errors).toHaveLength(2);
    expect(errors[0]).toContain('"allowedTypes" lists "Teaser" more than once');
    expect(errors[1]).toContain('"restrictedTypes" lists "_image" more than once');
  });
});
