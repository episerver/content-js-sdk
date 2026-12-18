import { test, expectTypeOf } from 'vitest';
import type {
  ContentProps,
  InferredAssetMetadata,
  InferredImageMetadata,
} from '../infer.js';
import type { TaxonomyTerm } from '../graph/index.js';
import { contentType, contract, displayTemplate } from '../model/index.js';

test('ContentProps works for non-content type', () => {
  expectTypeOf<ContentProps<number>>().toBeUnknown();
  expectTypeOf<ContentProps<string>>().toBeUnknown();
  expectTypeOf<ContentProps<boolean>>().toBeUnknown();
});

test('ContentProps works for basic properties', () => {
  type ExpectedType = {
    heading: string | null;
    subtitle: string | null;
    body: { json?: unknown; html?: string } | null;
    price: number | null;
    units: number | null;
    image: { url: { default: string | null; type: string | null } } | null;
  };

  const Article = contentType({
    key: 'Article',
    displayName: 'Article',
    baseType: '_page',
    properties: {
      heading: { type: 'string' },
      subtitle: { type: 'string' },
      body: { type: 'richText' },
      price: { type: 'float' },
      units: { type: 'integer' },
      image: { type: 'contentReference', allowedTypes: ['*'] },
    },
  });

  expectTypeOf<ContentProps<typeof Article>>().toExtend<ExpectedType>();
});

test('ContentProps works for array properties', () => {
  type ExpectedType = {
    heading: string[] | null;
    subtitle: string[] | null;
    body: Array<{ html?: string; json?: unknown }> | null;
    price: number[] | null;
    units: number[] | null;
    image: Array<{ url: { default: string | null; type: string | null } }> | null;
  };

  const Article = contentType({
    key: 'Article',
    displayName: 'Article',
    baseType: '_page',
    properties: {
      heading: { type: 'array', items: { type: 'string' } },
      subtitle: { type: 'array', items: { type: 'string' } },
      body: { type: 'array', items: { type: 'richText' } },
      price: { type: 'array', items: { type: 'float' } },
      units: { type: 'array', items: { type: 'integer' } },
      image: { type: 'array', items: { type: 'contentReference', allowedTypes: ['*'] } },
    },
  });

  expectTypeOf<ContentProps<typeof Article>>().toExtend<ExpectedType>();
});

test('ContentProps works for component properties', () => {
  type ExpectedType = {
    hero: {
      image: { url: { default: string | null; type: string | null } } | null;
    } | null;
  };

  const Hero = contentType({
    key: 'Hero',
    displayName: 'Hero',
    baseType: '_component',
    properties: {
      image: { type: 'contentReference', allowedTypes: ['*'] },
    },
  });

  const Article = contentType({
    key: 'Article',
    displayName: 'Article',
    baseType: '_page',
    properties: {
      hero: {
        type: 'component',
        contentType: Hero,
      },
    },
  });

  expectTypeOf<ContentProps<typeof Article>>().toExtend<ExpectedType>();
});

test('ContentProps includes _imageMetadata and _assetMetadata for image base type', () => {
  const ImageType = contentType({
    key: 'ImageMedia',
    displayName: 'Image Media',
    baseType: '_image',
    properties: {
      altText: { type: 'string' },
    },
  });

  type Result = ContentProps<typeof ImageType>;

  expectTypeOf<Result>().toHaveProperty('_imageMetadata');
  expectTypeOf<Result>().toHaveProperty('_assetMetadata');
  expectTypeOf<Result['_imageMetadata']>().toEqualTypeOf<InferredImageMetadata>();
  expectTypeOf<Result['_assetMetadata']>().toEqualTypeOf<InferredAssetMetadata>();
});

test('ContentProps includes _assetMetadata but not _imageMetadata for video base type', () => {
  const VideoType = contentType({
    key: 'VideoMedia',
    displayName: 'Video Media',
    baseType: '_video',
    properties: {
      duration: { type: 'integer' },
    },
  });

  type Result = ContentProps<typeof VideoType>;

  expectTypeOf<Result>().toHaveProperty('_assetMetadata');
  expectTypeOf<Result['_assetMetadata']>().toEqualTypeOf<InferredAssetMetadata>();
  expectTypeOf<Result>().not.toHaveProperty('_imageMetadata');
});

test('ContentProps does not include _assetMetadata or _imageMetadata for page base type', () => {
  const PageType = contentType({
    key: 'StartPage',
    displayName: 'Start Page',
    baseType: '_page',
    properties: {
      title: { type: 'string' },
    },
  });

  type Result = ContentProps<typeof PageType>;

  expectTypeOf<Result>().not.toHaveProperty('_imageMetadata');
  expectTypeOf<Result>().not.toHaveProperty('_assetMetadata');
});

test('ContentProps works for disabled keys', () => {
  type ExpectedType = {
    p2: string | null;
  };

  const c1 = contentType({
    key: 'c1',
    displayName: 'C1',
    baseType: '_component',
    properties: {
      p1: { type: 'string', indexingType: 'disabled' },
      p2: { type: 'string', indexingType: 'queryable' },
    },
  });

  expectTypeOf<ContentProps<typeof c1>>().toExtend<ExpectedType>();
});

test('ContentProps infers JsonValue for JSON properties', () => {
  const c1 = contentType({
    key: 'c1',
    displayName: 'C1',
    baseType: '_component',
    properties: {
      settings: { type: 'json' },
    },
  });

  type Result = ContentProps<typeof c1>;
  expectTypeOf<Result['settings']>().not.toBeAny();
});

test('ContentProps keeps every property when extending contracts without properties', () => {
  const Foo = contract({
    key: 'Foo',
    displayName: 'Foo',
    properties: { foo: { type: 'string' } },
  });
  const EmptyProps = contract({
    key: 'EmptyProps',
    displayName: 'Empty properties',
    properties: {},
  });
  const NoProps = contract({ key: 'NoProps', displayName: 'No properties' });

  const withEmptyProps = contentType({
    key: 'withEmptyProps',
    displayName: 'With empty properties',
    baseType: '_page',
    extends: [Foo, EmptyProps],
    properties: { test: { type: 'string' } },
  });

  const withNoProps = contentType({
    key: 'withNoProps',
    displayName: 'With no properties',
    baseType: '_page',
    extends: [Foo, NoProps],
    properties: { test: { type: 'string' } },
  });

  // A contract without properties must not erase the other contracts' properties,
  // nor the content type's own, nor add an index signature
  expectTypeOf<ContentProps<typeof withEmptyProps>['foo']>().toEqualTypeOf<
    string | null
  >();
  expectTypeOf<ContentProps<typeof withEmptyProps>['test']>().toEqualTypeOf<
    string | null
  >();
  expectTypeOf<ContentProps<typeof withNoProps>['foo']>().toEqualTypeOf<string | null>();
  expectTypeOf<ContentProps<typeof withNoProps>['test']>().toEqualTypeOf<string | null>();
});

test('TaxonomyTerm has the expected shape', () => {
  expectTypeOf<TaxonomyTerm>().toHaveProperty('description');
  expectTypeOf<TaxonomyTerm>().toHaveProperty('taxonomy');
  expectTypeOf<TaxonomyTerm>().toHaveProperty('usage');
  expectTypeOf<TaxonomyTerm>().toHaveProperty('isSelectable');
  expectTypeOf<TaxonomyTerm['key']>().toBeString();
  expectTypeOf<TaxonomyTerm['displayName']>().toEqualTypeOf<string | null>();
  expectTypeOf<TaxonomyTerm['sortOrder']>().toEqualTypeOf<number | null>();
  expectTypeOf<TaxonomyTerm['isAvailable']>().toEqualTypeOf<boolean | null>();
  expectTypeOf<TaxonomyTerm['path']>().toEqualTypeOf<
    Array<{
      key: string;
      displayName: string | null;
      description: string | null;
      taxonomy: string | null;
      usage: string | null;
    }>
  >();
});

test('ContentProps infers display template settings per editor', () => {
  const Styles = displayTemplate({
    key: 'Styles',
    displayName: 'Styles',
    isDefault: false,
    baseType: '_component',
    settings: {
      width: {
        editor: 'select',
        displayName: 'Width',
        sortOrder: 1,
        choices: { narrow: { displayName: 'Narrow', sortOrder: 1 } },
      },
      look: {
        editor: 'variant',
        displayName: 'Look',
        sortOrder: 2,
        choices: {
          light: { displayName: 'Light', sortOrder: 1 },
          dark: { displayName: 'Dark', sortOrder: 2 },
        },
      },
      bordered: {
        editor: 'checkbox',
        displayName: 'Bordered',
        sortOrder: 3,
        choices: {
          true: { displayName: 'Yes', sortOrder: 1 },
          false: { displayName: 'No', sortOrder: 2 },
        },
      },
    },
  });

  expectTypeOf<ContentProps<typeof Styles>['width']>().toEqualTypeOf<'narrow'>();
  expectTypeOf<ContentProps<typeof Styles>['look']>().toEqualTypeOf<'light' | 'dark'>();
  expectTypeOf<ContentProps<typeof Styles>['bordered']>().toEqualTypeOf<boolean>();
});
