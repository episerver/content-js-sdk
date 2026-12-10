import { describe, expect, test, beforeEach } from 'vitest';
import { GraphClient } from '../index.js';
import { contentType, initContentTypeRegistry } from '../../model/index.js';
import { createSingleContentQuery } from '../createQuery.js';
import { configureAdapter } from '../../context/config.js';
import { MemoryAdapter } from '../../core/context/memoryAdapter.js';
import { refreshCache } from '../../util/queryUtils.js';
import {
  type GraphRequestSpy,
  metadataResponse,
  sentQueries as allSentQueries,
  stubGraph,
} from './helpers.js';

/**
 * The single key never sees a draft, so this filter is a no-op there. It matters
 * under `auth`, where a credential with editorial access otherwise gets every
 * version of a page and renders whichever one Graph happened to return first.
 */

const PUBLISHED = 'status: { eq: "Published" }';

const ArticleType = contentType({
  key: 'Article',
  displayName: 'Article',
  baseType: '_page',
  properties: {},
});

const linksResponse = {
  _Content: {
    item: { _id: 'a', _metadata: { path: [] }, _link: { _Page: { items: [] } } },
  },
};

let client: GraphClient;
let mockRequest: GraphRequestSpy;

const stubArticle = (target: GraphClient) => {
  mockRequest = stubGraph(target, {
    metadata: metadataResponse(['Article']),
    operations: { GetPath: linksResponse, GetItems: linksResponse },
    content: { _Content: { item: { __typename: 'Article' }, items: [] } },
  });
};

/** Every query text the client sent, metadata requests included. */
const sentQueries = () => allSentQueries(mockRequest);

beforeEach(() => {
  initContentTypeRegistry([ArticleType]);
  refreshCache();
  // `getPreviewContent` stores what it fetched
  configureAdapter(new MemoryAdapter());
  client = new GraphClient('test-key');
  stubArticle(client);
});

describe('by default', () => {
  test.each([
    ['getContentByPath', () => client.getContentByPath('/news/')],
    ['getContent', () => client.getContent({ key: 'a' })],
    ['getPath', () => client.getPath({ key: 'a' })],
    ['getItems', () => client.getItems({ key: 'a' })],
  ])('%s filters every query it sends', async (_, run) => {
    await run();

    expect(sentQueries().length).toBeGreaterThan(0);
    for (const query of sentQueries()) expect(query).toContain(PUBLISHED);
  });

  // The identity filter is `_or`-shaped for a path, so the two have to be combined.
  test('combines the filter with a path lookup rather than replacing it', async () => {
    await client.getContentByPath('/news/');

    expect(sentQueries()[0]).toContain('_and');
    expect(sentQueries()[0]).toContain('hierarchical: { eq: $path }');
  });
});

describe('opting out', () => {
  test('per request', async () => {
    await client.getContentByPath('/news/', { publishedOnly: false });

    for (const query of sentQueries()) expect(query).not.toContain(PUBLISHED);
  });

  test('per client', async () => {
    const draftClient = new GraphClient('test-key', { query: { publishedOnly: false } });
    stubArticle(draftClient);

    await draftClient.getContentByPath('/news/');

    for (const query of sentQueries()) expect(query).not.toContain(PUBLISHED);
  });
});

/** Asking for one exact version and then filtering it out would return nothing. */
describe('requests for a specific version', () => {
  test('a preview is never filtered', async () => {
    await client.getPreviewContent({
      preview_token: 'token',
      key: 'a',
      ctx: 'edit',
      ver: '3',
      loc: 'en',
    });

    for (const query of sentQueries()) expect(query).not.toContain(PUBLISHED);
  });

  test('a reference pinning a version is not filtered', async () => {
    await client.getContent({ key: 'a', version: '3' });

    for (const query of sentQueries()) expect(query).not.toContain(PUBLISHED);
  });

  test('the same reference without a version is', async () => {
    await client.getContent({ key: 'a' });

    for (const query of sentQueries()) expect(query).toContain(PUBLISHED);
  });
});

// Query text is memoized, so a missing cache-key dimension serves the wrong query.
test('the filtered and unfiltered queries are cached apart', () => {
  const filtered = createSingleContentQuery('Article', { publishedOnly: true });
  const unfiltered = createSingleContentQuery('Article', { publishedOnly: false });

  expect(filtered).toContain(PUBLISHED);
  expect(unfiltered).not.toContain(PUBLISHED);
});
