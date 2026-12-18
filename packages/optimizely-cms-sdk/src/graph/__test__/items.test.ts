import { beforeEach, describe, expect, expectTypeOf, test } from 'vitest';
import { GraphClient } from '../index.js';
import type { GraphGetItemsOptions, SortableProperty } from '../index.js';
import { GraphMissingContentTypeError } from '../error.js';
import type { ContentProps } from '../../infer.js';
import { contentType, initContentTypeRegistry } from '../../model/index.js';
import {
  type GraphRequestSpy,
  contentQuery,
  metadataResponse,
  sentQueries,
  stubGraph,
} from './helpers.js';

// FIXTURES

const ArticlePage = contentType({
  key: 'ArticlePage',
  displayName: 'Article Page',
  baseType: '_page',
  properties: {
    title: { type: 'string', indexingType: 'queryable' },
    priority: { type: 'integer', indexingType: 'searchable' },
    summary: { type: 'string' },
    body: { type: 'richText' },
  },
});

const article = (key: string) => ({
  __typename: 'ArticlePage',
  _metadata: { key, types: ['ArticlePage', '_Page'] },
  title: `Title ${key}`,
});

const childrenResponse = (items: object[], total = items.length) => ({
  _Content: { item: { _id: 'parent', _link: { ArticlePage: { total, items } } } },
});

// SETUP

let client: GraphClient;

const stubChildren = (
  children: object | ((variables: Record<string, unknown>) => object),
) =>
  stubGraph(client, {
    metadata: metadataResponse(['StandardPage']),
    operations: { GetChildren: children },
  });

const childrenCalls = (spy: GraphRequestSpy) =>
  spy.mock.calls.filter(([query]) => String(query).includes('query GetChildren'));

beforeEach(() => {
  initContentTypeRegistry([ArticlePage]);
  client = new GraphClient('test-key');
});

// QUERY

describe('getItems with a type', () => {
  test('asks for the children of that type inside _link, with its fragment', async () => {
    const spy = stubChildren(childrenResponse([]));

    await client.getItems({ key: 'parent' }, { type: ArticlePage });

    const query = contentQuery(spy);
    expect(query).toContain('_link(type: ITEMS)');
    expect(query).toContain(
      'ArticlePage(locale: $locale, where: { _metadata: { status: { eq: "Published" } } }, orderBy: { _metadata: { sortOrder: ASC, key: ASC, locale: ASC } }, limit: $limit, skip: $skip)',
    );
    expect(query).toContain('...ArticlePage');
    expect(query).toContain('fragment ArticlePage');
  });

  test('asks for every version of the children of a versioned reference', async () => {
    const spy = stubChildren(childrenResponse([]));

    await client.getItems({ key: 'parent', version: '3' }, { type: ArticlePage });

    expect(contentQuery(spy)).toContain(
      'ArticlePage(locale: $locale, orderBy: { _metadata: { sortOrder: ASC, key: ASC, locale: ASC } }, limit: $limit, skip: $skip)',
    );
  });

  test('returns the children as content', async () => {
    stubChildren(childrenResponse([article('a'), article('b')]));

    const result = await client.getItems({ key: 'parent' }, { type: ArticlePage });

    expect(result?.map(it => it.title)).toEqual(['Title a', 'Title b']);
  });

  test('accepts the type by key', async () => {
    stubChildren(childrenResponse([article('a')]));

    const result = await client.getItems({ key: 'parent' }, { type: 'ArticlePage' });

    expect(result).toHaveLength(1);
  });

  test('returns null without asking for children when the page does not exist', async () => {
    const spy = stubGraph(client, { metadata: metadataResponse([]) });

    const result = await client.getItems({ key: 'missing' }, { type: ArticlePage });

    expect(result).toBeNull();
    expect(sentQueries(spy)).toHaveLength(1);
  });

  test('fetches every page of children', async () => {
    const spy = stubChildren(variables =>
      variables.skip === 0 ?
        childrenResponse(
          Array.from({ length: 100 }, (_, index) => article(`${index}`)),
          150,
        )
      : childrenResponse(
          Array.from({ length: 50 }, (_, index) => article(`${100 + index}`)),
          150,
        ),
    );

    const result = await client.getItems({ key: 'parent' }, { type: ArticlePage });

    expect(result).toHaveLength(150);
    expect(childrenCalls(spy).map(([, variables]) => variables)).toMatchObject([
      { skip: 0, limit: 100 },
      { skip: 100, limit: 100 },
    ]);
  });

  test('throws for a type that is not registered', async () => {
    stubChildren(childrenResponse([]));

    await expect(client.getItems({ key: 'parent' }, { type: 'Unknown' })).rejects.toThrow(
      GraphMissingContentTypeError,
    );
  });
});

// PROPERTY SORT

describe('getItems sort by property', () => {
  const orderByFor = async (sort: unknown) => {
    const spy = stubChildren(childrenResponse([]));
    await client.getItems({ key: 'parent' }, { type: ArticlePage, sort: sort as never });
    return contentQuery(spy).match(/orderBy: (\{.*\}), limit/)?.[1];
  };

  test('sorts by a sortable property, with key as tie-breaker', async () => {
    expect(await orderByFor({ property: 'title', direction: 'DESC' })).toBe(
      '{ title: DESC, _metadata: { key: ASC, locale: ASC } }',
    );
  });

  test('puts metadata keys after properties in one group', async () => {
    expect(
      await orderByFor([
        { property: 'priority' },
        { by: 'published', direction: 'DESC' },
      ]),
    ).toBe('{ priority: ASC, _metadata: { published: DESC, key: ASC, locale: ASC } }');
  });

  test('leaves out the tie-breaker when a property follows the metadata keys', async () => {
    expect(await orderByFor(['displayName', { property: 'title' }])).toBe(
      '{ _metadata: { displayName: ASC }, title: ASC }',
    );
  });

  test.each([
    [['displayName', { property: 'title' }, 'published'], 'one after another'],
    [{ property: 'summary' }, "set its indexingType to 'queryable' or 'searchable'"],
    [{ property: 'body' }, 'is a richText property'],
    [{ property: 'missing' }, 'has no property "missing"'],
    [{ property: 'constructor' }, 'has no property "constructor"'],
    [{ property: 'title', direction: 'UP' }, 'Invalid sort direction for "title"'],
  ])('rejects %j', async (sort, message) => {
    const spy = stubChildren(childrenResponse([]));

    await expect(
      client.getItems({ key: 'parent' }, { type: ArticlePage, sort: sort as never }),
    ).rejects.toThrow(message);
    expect(sentQueries(spy)).toHaveLength(0);
  });

  test('rejects a property sort without a type', async () => {
    const spy = stubGraph(client, { metadata: null });

    await expect(
      client.getItems({ key: 'parent' }, { sort: { property: 'title' } as never }),
    ).rejects.toThrow('needs the `type` option');
    expect(sentQueries(spy)).toHaveLength(0);
  });
});

// TYPES

describe('getItems types', () => {
  test('returns the content type props', () => {
    const fetchArticles = () => client.getItems('/', { type: ArticlePage });

    expectTypeOf(fetchArticles).returns.resolves.toEqualTypeOf<Array<
      ContentProps<typeof ArticlePage>
    > | null>();
  });

  test('returns link items without a type, also through ReturnType', () => {
    const fetchLinks = () => client.getItems('/', { sort: 'displayName' });
    type LinkItems = Awaited<ReturnType<typeof fetchLinks>>;

    expectTypeOf<
      Awaited<ReturnType<GraphClient['getItems']>>
    >().toEqualTypeOf<LinkItems>();
    expectTypeOf<NonNullable<LinkItems>[number]>().toHaveProperty('_metadata');
    expectTypeOf<NonNullable<LinkItems>[number]>().not.toHaveProperty('title');
  });

  test('offers only queryable and searchable scalar properties to sort by', () => {
    expectTypeOf<SortableProperty<typeof ArticlePage>>().toEqualTypeOf<
      'title' | 'priority'
    >();
  });

  test('rejects a property sort without a type', () => {
    expectTypeOf<{ sort: { property: 'title' } }>().not.toExtend<GraphGetItemsOptions>();
  });
});
