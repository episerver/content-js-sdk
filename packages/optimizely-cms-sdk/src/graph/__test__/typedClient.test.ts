import { beforeEach, describe, expect, test, expectTypeOf } from 'vitest';
import {
  GraphClient,
  createTypedClient,
  createTypedClientFromRegistry,
} from '../index.js';
import { contentType, initContentTypeRegistry } from '../../model/index.js';
import { contentQuery, metadataResponse, stubGraph } from './helpers.js';

// FIXTURES

const NewsPage = contentType({
  key: 'NewsPage',
  displayName: 'News Page',
  baseType: '_page' as const,
  properties: {
    headline: { type: 'string' as const },
    body: { type: 'richText' as const },
    publishDate: { type: 'dateTime' as const, indexingType: 'queryable' as const },
  },
});

const ArticlePage = contentType({
  key: 'ArticlePage',
  displayName: 'Article Page',
  baseType: '_page' as const,
  properties: {
    title: { type: 'string' as const },
    content: { type: 'richText' as const },
  },
});

const HeroBlock = contentType({
  key: 'HeroBlock',
  displayName: 'Hero Block',
  baseType: '_component' as const,
  properties: {
    heading: { type: 'string' as const },
  },
});

// SETUP

let client: GraphClient;

beforeEach(() => {
  initContentTypeRegistry([NewsPage, ArticlePage, HeroBlock]);
  client = new GraphClient('test-key');
});

// CREATE TYPED CLIENT

describe('createTypedClient', () => {
  test('creates namespaces for each key in the type map', () => {
    const typed = createTypedClient(client, {
      news: NewsPage,
      article: ArticlePage,
    });

    expect(typed.news).toBeDefined();
    expect(typed.article).toBeDefined();
  });

  test('namespace methods delegate to the underlying GraphClient', async () => {
    const typed = createTypedClient(client, { news: NewsPage });

    stubGraph(client, {
      metadata: metadataResponse(['NewsPage']),
      content: {
        _Content: { items: [{ _id: '1', _metadata: { types: ['NewsPage'] } }] },
      },
    });

    const result = await typed.news.getByPath('/news/post-1');
    expect(result).toHaveLength(1);
  });

  test('namespace has all expected methods', () => {
    const typed = createTypedClient(client, { news: NewsPage });
    expect(typeof typed.news.getByPath).toBe('function');
    expect(typeof typed.news.get).toBe('function');
    expect(typeof typed.news.getItems).toBe('function');
    expect(typeof typed.news.getPath).toBe('function');
  });
});

// CREATE TYPED CLIENT FROM REGISTRY

describe('createTypedClientFromRegistry', () => {
  test('creates namespaces from all registered content types', () => {
    const typed = createTypedClientFromRegistry(client);

    expect(typed.newspage).toBeDefined();
    expect(typed.articlepage).toBeDefined();
    expect(typed.heroblock).toBeDefined();
  });

  test('filters by baseType when specified', () => {
    const typed = createTypedClientFromRegistry(client, '_page');

    expect(typed.newspage).toBeDefined();
    expect(typed.articlepage).toBeDefined();
    expect(typed.heroblock).toBeUndefined();
  });

  test('keys are lowercased content type keys', () => {
    const typed = createTypedClientFromRegistry(client);
    const keys = Object.keys(typed);
    expect(keys).toContain('newspage');
    expect(keys).toContain('articlepage');
    expect(keys).toContain('heroblock');
  });
});

// GET ITEMS

describe('typed getItems', () => {
  const newsChildren = {
    _Content: {
      item: {
        _id: 'parent',
        _link: {
          NewsPage: {
            total: 1,
            items: [
              {
                __typename: 'NewsPage',
                _metadata: { key: 'news-1', types: ['NewsPage', '_Page'] },
                headline: 'Hello',
              },
            ],
          },
        },
      },
    },
  };

  test('asks for children of its own type, sorted by a property', async () => {
    const typed = createTypedClient(client, { news: NewsPage });
    const spy = stubGraph(client, {
      metadata: metadataResponse(['StandardPage']),
      operations: { GetChildren: newsChildren },
    });

    const result = await typed.news.getItems('/blog', {
      sort: { property: 'publishDate', direction: 'DESC' },
    });

    expect(contentQuery(spy)).toContain(
      'NewsPage(locale: $locale, orderBy: { publishDate: DESC, _metadata: { key: ASC } }',
    );
    expect(result?.map(it => it.headline)).toEqual(['Hello']);
  });
});

// SORT

describe('typed getItems sort', () => {
  test('accepts a sortable property', () => {
    const typed = createTypedClient(client, { news: NewsPage });
    expectTypeOf<{ sort: { property: 'publishDate'; direction: 'DESC' } }>().toExtend<
      NonNullable<Parameters<typeof typed.news.getItems>[1]>
    >();
  });

  test('rejects a property that is not queryable', () => {
    const typed = createTypedClient(client, { news: NewsPage });
    expectTypeOf<{ sort: { property: 'headline' } }>().not.toExtend<
      NonNullable<Parameters<typeof typed.news.getItems>[1]>
    >();
  });

  test('accepts a metadata sort', () => {
    const typed = createTypedClient(client, { news: NewsPage });
    expectTypeOf<{ sort: { by: 'published'; direction: 'DESC' } }>().toExtend<
      NonNullable<Parameters<typeof typed.news.getItems>[1]>
    >();
  });

  test('rejects a field it cannot sort by', () => {
    const typed = createTypedClient(client, { news: NewsPage });
    expectTypeOf<{ sort: 'headline' }>().not.toExtend<
      NonNullable<Parameters<typeof typed.news.getItems>[1]>
    >();
  });

  test('is not accepted by getPath', () => {
    const typed = createTypedClient(client, { news: NewsPage });
    expectTypeOf<
      NonNullable<Parameters<typeof typed.news.getPath>[1]>
    >().not.toHaveProperty('sort');
  });
});
