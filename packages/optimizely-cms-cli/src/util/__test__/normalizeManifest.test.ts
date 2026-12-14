import { describe, test, expect, onTestFinished, vi } from 'vitest';
import {
  diffItems,
  hashApplications,
  hashItem,
  hashItems,
  hashManifest,
  hashServerItems,
  normalizeItem,
  normalizeManifest,
  withoutServerManagedFields,
} from '../normalizeManifest.js';

const readOnly = {
  source: 'api',
  created: '2026-11-01T10:00:00Z',
  createdBy: 'client-id',
  lastModified: '2026-11-19T10:00:00Z',
  lastModifiedBy: 'someone@example.com',
};

const propertyDefaults = {
  isLocalized: false,
  isRequired: false,
  group: 'Content',
  sortOrder: 0,
  allowedTypes: [],
  restrictedTypes: [],
};

// shaped like the Tile type in samples/nextjs-template
const localTile = {
  key: 'Tile',
  displayName: 'Tile',
  baseType: '_component',
  mayContainTypes: ['*'],
  properties: {
    title: { type: 'string', displayName: 'Title' },
    description: { type: 'richText' },
  },
};

const serverTile = {
  ...readOnly,
  isContract: false,
  sortOrder: 0,
  mediaFileExtensions: [],
  compositionBehaviors: [],
  contracts: [],
  properties: {
    description: {
      ...propertyDefaults,
      type: 'richText',
      editorSettings: { preset: 'expanded' },
    },
    title: { ...propertyDefaults, displayName: 'Title', type: 'string' },
  },
  mayContainTypes: ['*'],
  baseType: '_component',
  displayName: 'Tile',
  key: 'Tile',
};

describe('normalizeItem', () => {
  test('brings a local content type and its server copy to the same shape', () => {
    expect(normalizeItem('contentTypes', serverTile)).toEqual(
      normalizeItem('contentTypes', localTile),
    );
  });

  test('removes read-only fields', () => {
    expect(
      normalizeItem('propertyGroups', { key: 'seo', sortOrder: 1, ...readOnly }),
    ).toEqual({
      key: 'seo',
      sortOrder: 1,
    });
  });

  test('removes null fields', () => {
    expect(
      normalizeItem('contentTypes', { key: 'Seo', isContract: true, baseType: null }),
    ).toEqual({
      key: 'Seo',
      isContract: true,
    });
  });

  test('removes null fields at every level', () => {
    expect(
      normalizeItem('contentTypes', {
        key: 'Hero',
        properties: { title: { type: 'string', pattern: null, items: { enum: null } } },
      }),
    ).toEqual({ key: 'Hero', properties: { title: { type: 'string', items: {} } } });
  });

  test('sorts keys at every level', () => {
    const normalized = normalizeItem('contentTypes', {
      key: 'Hero',
      baseType: '_component',
      properties: { title: { type: 'string', maxLength: 10 } },
    });

    expect(JSON.stringify(normalized)).toBe(
      '{"baseType":"_component","key":"Hero","properties":{"title":{"maxLength":10,"type":"string"}}}',
    );
  });

  test('keeps values that differ from the default', () => {
    const property = { type: 'string', isRequired: true, group: 'seo', sortOrder: 2 };

    expect(
      normalizeItem('contentTypes', { key: 'Hero', properties: { title: property } }),
    ).toEqual({
      key: 'Hero',
      properties: { title: property },
    });
  });

  test('treats ["*"] as the default mayContainTypes of contracts only', () => {
    const contract = { key: 'Seo', isContract: true, mayContainTypes: ['*'] };
    const contentType = { key: 'Hero', mayContainTypes: ['*'] };

    expect(normalizeItem('contentTypes', contract)).toEqual({
      key: 'Seo',
      isContract: true,
    });
    expect(normalizeItem('contentTypes', contentType)).toEqual(contentType);
  });

  test('treats the expanded editor preset as the rich text default only', () => {
    const properties = {
      body: { type: 'richText', editorSettings: { preset: 'expanded' } },
      summary: { type: 'richText', editorSettings: { preset: 'minimal' } },
      other: { type: 'string', editorSettings: { preset: 'expanded' } },
    };

    expect(
      normalizeItem('contentTypes', { key: 'Article', properties }).properties,
    ).toEqual({
      body: { type: 'richText' },
      other: { type: 'string', editorSettings: { preset: 'expanded' } },
      summary: { type: 'richText', editorSettings: { preset: 'minimal' } },
    });
  });

  test('treats the available display mode as the property default', () => {
    const properties = {
      title: { type: 'string', displayMode: 'available' },
      body: { type: 'richText', displayMode: 'available' },
      secret: { type: 'string', displayMode: 'hidden' },
    };

    expect(
      normalizeItem('contentTypes', { key: 'Article', properties }).properties,
    ).toEqual({
      body: { type: 'richText' },
      secret: { displayMode: 'hidden', type: 'string' },
      title: { type: 'string' },
    });
  });

  test('compares dateTime limits as UTC instants', () => {
    const local = {
      key: 'Event',
      properties: {
        start: {
          type: 'dateTime',
          minimum: '2020-01-01T00:00:00Z',
          maximum: '2030-12-31T23:59:59+02:00',
        },
        dates: {
          type: 'array',
          items: { type: 'dateTime', minimum: '2020-01-01T00:00:00.500Z' },
        },
      },
    };
    const server = {
      key: 'Event',
      properties: {
        start: {
          ...propertyDefaults,
          type: 'dateTime',
          minimum: '2020-01-01T00:00:00+00:00',
          maximum: '2030-12-31T21:59:59+00:00',
        },
        dates: {
          ...propertyDefaults,
          type: 'array',
          items: { type: 'dateTime', minimum: '2020-01-01T00:00:00.5+00:00' },
        },
      },
    };

    expect(normalizeItem('contentTypes', server)).toEqual(
      normalizeItem('contentTypes', local),
    );
  });

  test.each(['America/New_York', 'Asia/Tokyo'])(
    'reads dateTime limits without an offset as UTC in %s',
    timeZone => {
      vi.stubEnv('TZ', timeZone);
      onTestFinished(() => void vi.unstubAllEnvs());
      const limits = (minimum: string, maximum: string) => ({
        key: 'Event',
        properties: { start: { type: 'dateTime', minimum, maximum } },
      });

      expect(
        normalizeItem('contentTypes', limits('2020-01-01', '2030-12-31T23:59:59.250')),
      ).toEqual(
        normalizeItem(
          'contentTypes',
          limits('2020-01-01T00:00:00+00:00', '2030-12-31T23:59:59.25+00:00'),
        ),
      );
    },
  );

  test('leaves limits of other types and non-ISO or invalid dates as they are', () => {
    const properties = {
      count: { type: 'integer', minimum: 1, maximum: 10 },
      start: { type: 'dateTime', minimum: 'not a date', maximum: 'March 7 2030' },
      end: { type: 'dateTime', minimum: '2020', maximum: '2030-13-45T00:00:00Z' },
    };

    expect(
      normalizeItem('contentTypes', { key: 'Event', properties }).properties,
    ).toEqual(properties);
  });

  test('removes defaults from array items', () => {
    const list = {
      type: 'array',
      items: { type: 'content', allowedTypes: [], restrictedTypes: ['Hero'] },
    };

    expect(
      normalizeItem('contentTypes', { key: 'Page', properties: { list } }).properties,
    ).toEqual({
      list: { type: 'array', items: { type: 'content', restrictedTypes: ['Hero'] } },
    });
  });

  test('removes display template defaults', () => {
    expect(
      normalizeItem('displayTemplates', {
        key: 'TileRow',
        nodeType: 'row',
        isDefault: false,
        settings: {},
        ...readOnly,
      }),
    ).toEqual({ key: 'TileRow', nodeType: 'row' });
  });
});

const template = (isDefault: boolean) =>
  normalizeManifest({
    displayTemplates: [{ key: 'TileCard', contentType: 'Tile', isDefault }],
  });
const templateWithoutDefault = {
  'displayTemplates:TileCard': { contentType: 'Tile', key: 'TileCard' },
};

describe('withoutServerManagedFields', () => {
  test.each([
    ['a non-default local template', template(false)],
    ['no local template', {}],
    ['no local items at all', undefined],
  ])('drops a server-picked default for %s', (_, localItems) => {
    expect(withoutServerManagedFields(template(true), localItems)).toEqual(
      templateWithoutDefault,
    );
  });

  test('keeps the default when the local template asks for it', () => {
    expect(withoutServerManagedFields(template(true), template(true))).toEqual(
      template(true),
    );
    expect(withoutServerManagedFields(template(false), template(true))).not.toEqual(
      template(true),
    );
  });

  test('leaves other sections as they are', () => {
    const items = normalizeManifest({ contentTypes: [serverTile] });

    expect(withoutServerManagedFields(items)).toEqual(items);
  });
});

describe('hashServerItems', () => {
  test('ignores fields the server sets on its own', () => {
    expect(hashServerItems(template(true))).toEqual(hashServerItems(template(false)));
    expect(hashServerItems(template(true))).toEqual(hashItems(templateWithoutDefault));
  });
});

describe('diffItems', () => {
  test('lists differing fields by dotted path, in key order', () => {
    expect(
      diffItems(
        { key: 'Hero', displayName: 'Hero', properties: { title: { maxLength: 80 } } },
        {
          key: 'Hero',
          displayName: 'Hero (teammate)',
          properties: { body: { type: 'richText' } },
        },
      ),
    ).toEqual([
      { path: 'displayName', local: 'Hero', server: 'Hero (teammate)' },
      { path: 'properties.body', local: undefined, server: { type: 'richText' } },
      { path: 'properties.title', local: { maxLength: 80 }, server: undefined },
    ]);
  });

  test('compares arrays as a whole', () => {
    expect(diffItems({ allowedTypes: ['A', 'B'] }, { allowedTypes: ['B', 'A'] })).toEqual(
      [{ path: 'allowedTypes', local: ['A', 'B'], server: ['B', 'A'] }],
    );
  });

  test('is empty for equal items', () => {
    expect(
      diffItems(
        normalizeItem('contentTypes', localTile),
        normalizeItem('contentTypes', serverTile),
      ),
    ).toEqual([]);
  });
});

describe('hashApplications', () => {
  const applications = [
    { key: 'site', displayName: 'Site' },
    { key: 'blog', displayName: 'Blog' },
  ];
  test('hashes each application on its own, keyed by its key', () => {
    const hashes = hashApplications(applications);
    const renamed = hashApplications([
      applications[0],
      { ...applications[1], displayName: 'Blog (renamed)' },
    ]);

    expect(Object.keys(hashes)).toEqual(['site', 'blog']);
    expect(renamed.site).toBe(hashes.site);
    expect(renamed.blog).not.toBe(hashes.blog);
  });
});

describe('hashItem', () => {
  test('hashes a local item and its server copy equally', () => {
    expect(hashItem('contentTypes', serverTile)).toBe(
      hashItem('contentTypes', localTile),
    );
  });

  test('changes when a value changes', () => {
    const edited = { ...localTile, displayName: 'Tile (teammate)' };

    expect(hashItem('contentTypes', edited)).not.toBe(
      hashItem('contentTypes', localTile),
    );
  });

  test('hashes every item of a manifest by section and key', () => {
    const hashes = hashManifest({
      contentTypes: [localTile],
      displayTemplates: null,
      propertyGroups: [{ key: 'seo', displayName: 'SEO', sortOrder: 1 }],
    });

    expect(hashes).toEqual({
      'contentTypes:Tile': hashItem('contentTypes', localTile),
      'propertyGroups:seo': hashItem('propertyGroups', {
        key: 'seo',
        displayName: 'SEO',
        sortOrder: 1,
      }),
    });
  });

  test('keeps array order significant', () => {
    const allowed = (allowedTypes: string[]) => ({
      key: 'Page',
      properties: { link: { type: 'contentReference', allowedTypes } },
    });

    expect(hashItem('contentTypes', allowed(['_page', '_image']))).not.toBe(
      hashItem('contentTypes', allowed(['_image', '_page'])),
    );
  });
});
