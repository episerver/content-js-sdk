/**
 * @vitest-environment node
 */
import { type MockInstance, describe, expect, test, vi, beforeEach } from 'vitest';
import { GraphClient } from '../index.js';
import { referenceScalarFilter } from '../filters.js';
import { parseGraphReference } from '../options.js';
import { contentType, initContentTypeRegistry } from '../../model/index.js';

vi.mock('../../context/config.js', () => ({
  setContext: vi.fn(),
}));

describe('GraphReference type and filters', () => {
  describe('referenceScalarFilter()', () => {
    test('creates filter with key only', () => {
      const result = referenceScalarFilter({ key: '880777d5a2824399b07e93e3ca70668e' });
      expect(result).toEqual({
        filterShape: 'by-key',
        variables: { key: '880777d5a2824399b07e93e3ca70668e' },
      });
    });

    test('creates filter with key and locale', () => {
      const result = referenceScalarFilter({
        key: '880777d5a2824399b07e93e3ca70668e',
        locale: 'en',
      });
      expect(result).toEqual({
        filterShape: 'by-key',
        variables: {
          key: '880777d5a2824399b07e93e3ca70668e',
          locale: ['en'],
        },
      });
    });

    test('creates filter with key and version', () => {
      const result = referenceScalarFilter({
        key: '880777d5a2824399b07e93e3ca70668e',
        version: '123',
      });
      expect(result).toEqual({
        filterShape: 'by-key',
        variables: {
          key: '880777d5a2824399b07e93e3ca70668e',
          version: '123',
        },
      });
    });

    test('includes both version and locale when both are provided', () => {
      const result = referenceScalarFilter({
        key: '880777d5a2824399b07e93e3ca70668e',
        locale: 'en',
        version: '123',
      });
      expect(result.filterShape).toBe('by-key');
      expect(result.variables).toEqual({
        key: '880777d5a2824399b07e93e3ca70668e',
        version: '123',
        locale: ['en'],
      });
    });
  });
});

describe('parseGraphReference()', () => {
  test('parses key only format', () => {
    const result = parseGraphReference('graph://880777d5a2824399b07e93e3ca70668e');
    expect(result).toEqual({
      key: '880777d5a2824399b07e93e3ca70668e',
    });
  });

  test('parses type/key format', () => {
    const result = parseGraphReference('graph://Page/880777d5a2824399b07e93e3ca70668e');
    expect(result).toEqual({
      type: 'Page',
      key: '880777d5a2824399b07e93e3ca70668e',
    });
  });

  test('parses source/type/key format', () => {
    const result = parseGraphReference(
      'graph://cms/Page/880777d5a2824399b07e93e3ca70668e',
    );
    expect(result).toEqual({
      source: 'cms',
      type: 'Page',
      key: '880777d5a2824399b07e93e3ca70668e',
    });
  });

  test('parses with locale query parameter', () => {
    const result = parseGraphReference('graph://880777d5a2824399b07e93e3ca70668e?loc=en');
    expect(result).toEqual({
      key: '880777d5a2824399b07e93e3ca70668e',
      locale: 'en',
    });
  });

  test('parses with version query parameter', () => {
    const result = parseGraphReference(
      'graph://880777d5a2824399b07e93e3ca70668e?ver=123',
    );
    expect(result).toEqual({
      key: '880777d5a2824399b07e93e3ca70668e',
      version: '123',
    });
  });

  test('parses with both locale and version', () => {
    const result = parseGraphReference(
      'graph://880777d5a2824399b07e93e3ca70668e?loc=en&ver=123',
    );
    expect(result).toEqual({
      key: '880777d5a2824399b07e93e3ca70668e',
      locale: 'en',
      version: '123',
    });
  });

  test('parses full format with all parameters', () => {
    const result = parseGraphReference(
      'graph://cms/Page/880777d5a2824399b07e93e3ca70668e?loc=en&ver=123',
    );
    expect(result).toEqual({
      source: 'cms',
      type: 'Page',
      key: '880777d5a2824399b07e93e3ca70668e',
      locale: 'en',
      version: '123',
    });
  });

  test('throws error for invalid protocol', () => {
    expect(() => {
      parseGraphReference('http://880777d5a2824399b07e93e3ca70668e');
    }).toThrow('Invalid graph reference format');
  });

  test('throws error for missing key', () => {
    expect(() => {
      parseGraphReference('graph://');
    }).toThrow('Expected at least key to be present');
  });

  test('handles trailing slashes', () => {
    const result = parseGraphReference(
      'graph://cms/Page/880777d5a2824399b07e93e3ca70668e/',
    );
    expect(result).toEqual({
      source: 'cms',
      type: 'Page',
      key: '880777d5a2824399b07e93e3ca70668e',
    });
  });

  test('omits locale and version given as empty parameters', () => {
    expect(parseGraphReference('graph://Page/abc?loc=&ver=')).toEqual({
      type: 'Page',
      key: 'abc',
    });
  });
});

describe('GraphClient.getContent() with GraphReference', () => {
  let client: GraphClient;
  let mockRequest: MockInstance<GraphClient['request']>;

  beforeEach(() => {
    // Initialize content type registry with a test Page type
    const pageType = contentType({
      key: 'Page',
      displayName: 'Page',
      baseType: '_page',
      properties: {
        title: { type: 'string', displayName: 'Title' },
        content: { type: 'string', displayName: 'Content' },
      },
    });
    initContentTypeRegistry([pageType]);

    client = new GraphClient('test-key');
    mockRequest = vi.spyOn(client, 'request');
  });

  test('fetches content by key only (latest published)', async () => {
    // Mock getContentMetaData response
    mockRequest
      .mockResolvedValueOnce({
        _Content: {
          item: {
            _metadata: {
              types: ['Page'],
            },
          },
        },
        damAssetType: null,
      })
      // Mock actual content response
      .mockResolvedValueOnce({
        _Content: {
          item: {
            __typename: 'Page',
            Page__title: 'Test Page',
          },
        },
      });

    await client.getContent({ key: '880777d5a2824399b07e93e3ca70668e' });

    expect(mockRequest).toHaveBeenCalledTimes(2);
    expect(mockRequest).toHaveBeenNthCalledWith(
      1,
      expect.any(String),
      {
        key: '880777d5a2824399b07e93e3ca70668e',
      },
      undefined,
      true,
      undefined,
      true,
    );
  });

  test('fetches content by key and locale', async () => {
    mockRequest
      .mockResolvedValueOnce({
        _Content: {
          item: {
            _metadata: {
              types: ['Page'],
            },
          },
        },
        damAssetType: null,
      })
      .mockResolvedValueOnce({
        _Content: {
          item: {
            __typename: 'Page',
            Page__title: 'Test Page',
          },
        },
      });

    await client.getContent({ key: '880777d5a2824399b07e93e3ca70668e', locale: 'en' });

    expect(mockRequest).toHaveBeenNthCalledWith(
      1,
      expect.any(String),
      {
        key: '880777d5a2824399b07e93e3ca70668e',
        locale: ['en'],
      },
      undefined,
      true,
      undefined,
      true,
    );
  });

  test('fetches content by key and version', async () => {
    mockRequest
      .mockResolvedValueOnce({
        _Content: {
          item: {
            _metadata: {
              types: ['Page'],
            },
          },
        },
        damAssetType: null,
      })
      .mockResolvedValueOnce({
        _Content: {
          item: {
            __typename: 'Page',
            Page__title: 'Test Page',
          },
        },
      });

    await client.getContent({ key: '880777d5a2824399b07e93e3ca70668e', version: '123' });

    expect(mockRequest).toHaveBeenNthCalledWith(
      1,
      expect.any(String),
      {
        key: '880777d5a2824399b07e93e3ca70668e',
        version: '123',
      },
      undefined,
      true,
      undefined,
      true,
    );
  });

  test('includes both version and locale when both provided', async () => {
    mockRequest
      .mockResolvedValueOnce({
        _Content: {
          item: {
            _metadata: {
              types: ['Page'],
            },
          },
        },
        damAssetType: null,
      })
      .mockResolvedValueOnce({
        _Content: {
          item: {
            __typename: 'Page',
            Page__title: 'Test Page',
          },
        },
      });

    await client.getContent({
      key: '880777d5a2824399b07e93e3ca70668e',
      locale: 'en',
      version: '123',
    });

    expect(mockRequest).toHaveBeenNthCalledWith(
      1,
      expect.any(String),
      {
        key: '880777d5a2824399b07e93e3ca70668e',
        version: '123',
        locale: ['en'],
      },
      undefined,
      true,
      undefined,
      true,
    );
  });

  test('supports string format (graph://)', async () => {
    mockRequest
      .mockResolvedValueOnce({
        _Content: {
          item: {
            _metadata: {
              types: ['Page'],
            },
          },
        },
        damAssetType: null,
      })
      .mockResolvedValueOnce({
        _Content: {
          item: {
            __typename: 'Page',
            Page__title: 'Test Page',
          },
        },
      });

    await client.getContent(
      'graph://cms/Page/880777d5a2824399b07e93e3ca70668e?loc=en&ver=123',
    );

    expect(mockRequest).toHaveBeenNthCalledWith(
      1,
      expect.any(String),
      {
        key: '880777d5a2824399b07e93e3ca70668e',
        version: '123',
        locale: ['en'],
      },
      undefined,
      true,
      undefined,
      true,
    );
  });

  test('supports preview token', async () => {
    const previewToken = 'test-preview-token';

    mockRequest
      .mockResolvedValueOnce({
        _Content: {
          item: {
            _metadata: {
              types: ['Page'],
            },
          },
        },
        damAssetType: null,
      })
      .mockResolvedValueOnce({
        _Content: {
          item: {
            __typename: 'Page',
            Page__title: 'Test Page',
          },
        },
      });

    await client.getContent(
      { key: '880777d5a2824399b07e93e3ca70668e', version: '123' },
      { previewToken },
    );

    // Both requests should include preview token
    expect(mockRequest).toHaveBeenNthCalledWith(
      1,
      expect.any(String),
      expect.any(Object),
      previewToken,
      false,
      undefined,
      true,
    );
    expect(mockRequest).toHaveBeenNthCalledWith(
      2,
      expect.any(String),
      expect.any(Object),
      previewToken,
      false, // Don't cache preview content
      undefined,
      true,
    );
  });

  test('returns null when content not found', async () => {
    mockRequest.mockResolvedValueOnce({
      _Content: {
        item: {
          _metadata: {
            types: null,
          },
        },
      },
      damAssetType: null,
    });

    const result = await client.getContent({ key: 'nonexistent' });

    expect(result).toBeNull();
  });

  test('removes type prefixes from response', async () => {
    mockRequest
      .mockResolvedValueOnce({
        _Content: {
          item: {
            _metadata: {
              types: ['Page'],
            },
          },
        },
        damAssetType: null,
      })
      .mockResolvedValueOnce({
        _Content: {
          item: {
            __typename: 'Page',
            Page__title: 'Test Page',
            Page__content: 'Test content',
            _metadata: {
              key: '880777d5a2824399b07e93e3ca70668e',
            },
          },
        },
      });

    const result = await client.getContent({ key: '880777d5a2824399b07e93e3ca70668e' });

    expect(result).toEqual({
      __typename: 'Page',
      title: 'Test Page',
      content: 'Test content',
      _metadata: {
        key: '880777d5a2824399b07e93e3ca70668e',
      },
    });
  });

  test('cache parameter is true when not in preview mode', async () => {
    mockRequest
      .mockResolvedValueOnce({
        _Content: {
          item: {
            _metadata: {
              types: ['Page'],
            },
          },
        },
        damAssetType: null,
      })
      .mockResolvedValueOnce({
        _Content: {
          item: {
            __typename: 'Page',
            Page__title: 'Test Page',
          },
        },
      });

    await client.getContent({ key: '880777d5a2824399b07e93e3ca70668e' });

    // Second call should have cache = true (4th parameter)
    expect(mockRequest).toHaveBeenNthCalledWith(
      2,
      expect.any(String),
      expect.any(Object),
      undefined,
      true, // Cache enabled for non-preview
      undefined,
      true,
    );
  });

  test('cache parameter is false when in preview mode', async () => {
    mockRequest
      .mockResolvedValueOnce({
        _Content: {
          item: {
            _metadata: {
              types: ['Page'],
            },
          },
        },
        damAssetType: null,
      })
      .mockResolvedValueOnce({
        _Content: {
          item: {
            __typename: 'Page',
            Page__title: 'Test Page',
          },
        },
      });

    await client.getContent(
      { key: '880777d5a2824399b07e93e3ca70668e' },
      { previewToken: 'preview-token' },
    );

    // Second call should have cache = false (4th parameter)
    expect(mockRequest).toHaveBeenNthCalledWith(
      2,
      expect.any(String),
      expect.any(Object),
      'preview-token',
      false, // Cache disabled for preview
      undefined,
      true,
    );
  });

  test('slot parameter defaults to undefined (Current)', async () => {
    mockRequest
      .mockResolvedValueOnce({
        _Content: {
          item: {
            _metadata: {
              types: ['Page'],
            },
          },
        },
        damAssetType: null,
      })
      .mockResolvedValueOnce({
        _Content: {
          item: {
            __typename: 'Page',
            Page__title: 'Test Page',
          },
        },
      });

    await client.getContent({ key: '880777d5a2824399b07e93e3ca70668e' });

    // slot (6th parameter) should default to undefined
    expect(mockRequest).toHaveBeenNthCalledWith(
      2,
      expect.any(String),
      expect.any(Object),
      undefined,
      true,
      undefined, // no slot = Current (default)
      true,
    );
  });

  test('slot parameter can be set to New for smooth rebuild', async () => {
    mockRequest
      .mockResolvedValueOnce({
        _Content: {
          item: {
            _metadata: {
              types: ['Page'],
            },
          },
        },
        damAssetType: null,
      })
      .mockResolvedValueOnce({
        _Content: {
          item: {
            __typename: 'Page',
            Page__title: 'Test Page',
          },
        },
      });

    await client.getContent({ key: '880777d5a2824399b07e93e3ca70668e' }, { slot: 'New' });

    // slot (6th parameter) should be 'New' → sends cg-query-new header
    expect(mockRequest).toHaveBeenNthCalledWith(
      2,
      expect.any(String),
      expect.any(Object),
      undefined,
      true,
      'New', // slot set to New for smooth rebuild
      true,
    );
  });

  test('slot parameter inherits from global config', async () => {
    const customClient = new GraphClient('test-key', { query: { slot: 'New' } });
    const customMockRequest = vi.spyOn(customClient, 'request');

    customMockRequest
      .mockResolvedValueOnce({
        _Content: {
          item: {
            _metadata: {
              types: ['Page'],
            },
          },
        },
        damAssetType: null,
      })
      .mockResolvedValueOnce({
        _Content: {
          item: {
            __typename: 'Page',
            Page__title: 'Test Page',
          },
        },
      });

    await customClient.getContent({ key: '880777d5a2824399b07e93e3ca70668e' });

    expect(customMockRequest).toHaveBeenNthCalledWith(
      2,
      expect.any(String),
      expect.any(Object),
      undefined,
      true,
      'New', // inherited from global config
      true,
    );
  });

  test('per-request options override global config for all query options', async () => {
    const customClient = new GraphClient('test-key', {
      query: { cache: true, slot: 'Current' },
    });
    const customMockRequest = vi.spyOn(customClient, 'request');

    customMockRequest
      .mockResolvedValueOnce({
        _Content: {
          item: {
            _metadata: {
              types: ['Page'],
            },
          },
        },
        damAssetType: null,
      })
      .mockResolvedValueOnce({
        _Content: {
          item: {
            __typename: 'Page',
            Page__title: 'Test Page',
          },
        },
      });

    await customClient.getContent(
      { key: '880777d5a2824399b07e93e3ca70668e' },
      {
        cache: false,
        slot: 'New',
      },
    );

    expect(customMockRequest).toHaveBeenNthCalledWith(
      2,
      expect.any(String),
      expect.any(Object),
      undefined,
      false, // cache overridden
      'New', // slot overridden
      true,
    );
  });
});

describe('GraphClient.getPath() with GraphReference', () => {
  let client: GraphClient;
  let mockRequest: MockInstance<GraphClient['request']>;

  beforeEach(() => {
    client = new GraphClient('test-key');
    mockRequest = vi.spyOn(client, 'request');
  });

  test('fetches path using GraphReference object', async () => {
    mockRequest.mockResolvedValueOnce({
      _Content: {
        item: {
          _id: 'test-id',
          _metadata: {
            path: ['key1', 'key2', 'key3'],
          },
          _link: {
            _Page: {
              items: [
                { _metadata: { key: 'key1', displayName: 'Home' } },
                { _metadata: { key: 'key2', displayName: 'Blog' } },
                { _metadata: { key: 'key3', displayName: 'Post' } },
              ],
            },
          },
        },
      },
    });

    const result = await client.getPath({
      key: '880777d5a2824399b07e93e3ca70668e',
      locale: 'en',
    });

    expect(mockRequest).toHaveBeenCalledWith(
      expect.any(String),
      {
        key: '880777d5a2824399b07e93e3ca70668e',
        locale: ['en'],
      },
      undefined,
      true,
      undefined,
      true,
    );
    expect(result).toHaveLength(3);
  });

  test('fetches path using graph:// string format', async () => {
    mockRequest.mockResolvedValueOnce({
      _Content: {
        item: {
          _id: 'test-id',
          _metadata: {
            path: ['key1'],
          },
          _link: {
            _Page: {
              items: [{ _metadata: { key: 'key1', displayName: 'Home' } }],
            },
          },
        },
      },
    });

    await client.getPath('graph://Page/880777d5a2824399b07e93e3ca70668e?loc=en');

    expect(mockRequest).toHaveBeenCalledWith(
      expect.any(String),
      {
        key: '880777d5a2824399b07e93e3ca70668e',
        locale: ['en'],
      },
      undefined,
      true,
      undefined,
      true,
    );
  });

  test('fetches path using regular path string', async () => {
    mockRequest.mockResolvedValueOnce({
      _Content: {
        item: {
          _id: 'test-id',
          _metadata: {
            path: ['key1'],
          },
          _link: {
            _Page: {
              items: [{ _metadata: { key: 'key1', displayName: 'Home' } }],
            },
          },
        },
      },
    });

    await client.getPath('/blog/post-1');

    expect(mockRequest).toHaveBeenCalledWith(
      expect.any(String),
      {
        path: '/blog/post-1/',
        pathNoSlash: '/blog/post-1',
        locale: undefined,
      },
      undefined,
      true,
      undefined,
      true,
    );
  });

  test('returns null when page does not exist', async () => {
    mockRequest.mockResolvedValueOnce({
      _Content: {
        item: {
          _id: null,
        },
      },
    });

    const result = await client.getPath({ key: 'nonexistent' });

    expect(result).toBeNull();
  });

  test('supports locales option with GraphReference', async () => {
    mockRequest.mockResolvedValueOnce({
      _Content: {
        item: {
          _id: 'test-id',
          _metadata: {
            path: ['key1'],
          },
          _link: {
            _Page: {
              items: [{ _metadata: { key: 'key1' } }],
            },
          },
        },
      },
    });

    await client.getPath(
      { key: '880777d5a2824399b07e93e3ca70668e' },
      { locales: ['en', 'sv'] },
    );

    expect(mockRequest).toHaveBeenCalledWith(
      expect.any(String),
      {
        key: '880777d5a2824399b07e93e3ca70668e',
        locale: ['en', 'sv'],
      },
      undefined,
      true,
      undefined,
      true,
    );
  });
});

describe('GraphClient.getItems() with GraphReference', () => {
  let client: GraphClient;
  let mockRequest: MockInstance<GraphClient['request']>;

  beforeEach(() => {
    client = new GraphClient('test-key');
    mockRequest = vi.spyOn(client, 'request');
  });

  test('fetches items using GraphReference object', async () => {
    mockRequest.mockResolvedValueOnce({
      _Content: {
        item: {
          _id: 'test-id',
          _link: {
            _Page: {
              items: [
                { _metadata: { key: 'child1', displayName: 'Child 1' } },
                { _metadata: { key: 'child2', displayName: 'Child 2' } },
              ],
            },
          },
        },
      },
    });

    const result = await client.getItems({
      key: '880777d5a2824399b07e93e3ca70668e',
      locale: 'en',
    });

    expect(mockRequest).toHaveBeenCalledWith(
      expect.any(String),
      {
        key: '880777d5a2824399b07e93e3ca70668e',
        locale: ['en'],
        skip: 0,
        limit: 100,
      },
      undefined,
      true,
      undefined,
      true,
    );
    expect(result).toHaveLength(2);
  });

  test('fetches items using graph:// string format', async () => {
    mockRequest.mockResolvedValueOnce({
      _Content: {
        item: {
          _id: 'test-id',
          _link: {
            _Page: {
              items: [{ _metadata: { key: 'child1' } }],
            },
          },
        },
      },
    });

    await client.getItems('graph://Page/880777d5a2824399b07e93e3ca70668e?loc=en');

    expect(mockRequest).toHaveBeenCalledWith(
      expect.any(String),
      {
        key: '880777d5a2824399b07e93e3ca70668e',
        locale: ['en'],
        skip: 0,
        limit: 100,
      },
      undefined,
      true,
      undefined,
      true,
    );
  });

  test('fetches items using regular path string', async () => {
    mockRequest.mockResolvedValueOnce({
      _Content: {
        item: {
          _id: 'test-id',
          _link: {
            _Page: {
              items: [],
            },
          },
        },
      },
    });

    await client.getItems('/blog');

    expect(mockRequest).toHaveBeenCalledWith(
      expect.any(String),
      {
        path: '/blog/',
        pathNoSlash: '/blog',
        locale: undefined,
        skip: 0,
        limit: 100,
      },
      undefined,
      true,
      undefined,
      true,
    );
  });

  test('returns null when page does not exist', async () => {
    mockRequest.mockResolvedValueOnce({
      _Content: {
        item: {
          _id: null,
        },
      },
    });

    const result = await client.getItems({ key: 'nonexistent' });

    expect(result).toBeNull();
  });

  test('supports locales option with GraphReference', async () => {
    mockRequest.mockResolvedValueOnce({
      _Content: {
        item: {
          _id: 'test-id',
          _link: {
            _Page: {
              items: [],
            },
          },
        },
      },
    });

    await client.getItems(
      { key: '880777d5a2824399b07e93e3ca70668e' },
      { locales: ['en', 'sv'] },
    );

    expect(mockRequest).toHaveBeenCalledWith(
      expect.any(String),
      {
        key: '880777d5a2824399b07e93e3ca70668e',
        locale: ['en', 'sv'],
        skip: 0,
        limit: 100,
      },
      undefined,
      true,
      undefined,
      true,
    );
  });

  test('returns items with metadata', async () => {
    const mockItems = [
      {
        _metadata: {
          key: 'child1',
          displayName: 'Child 1',
          locale: 'en',
          types: ['Page'],
        },
      },
      {
        _metadata: {
          key: 'child2',
          displayName: 'Child 2',
          locale: 'en',
          types: ['Page'],
        },
      },
    ];

    mockRequest.mockResolvedValueOnce({
      _Content: {
        item: {
          _id: 'test-id',
          _link: {
            _Page: {
              items: mockItems,
            },
          },
        },
      },
    });

    const result = await client.getItems({ key: '880777d5a2824399b07e93e3ca70668e' });

    expect(result).toEqual(mockItems);
  });
});

describe('GraphClient.getItems() sort', () => {
  let client: GraphClient;
  let mockRequest: MockInstance<GraphClient['request']>;

  const itemsResponse = (items: object[] = []) => ({
    _Content: { item: { _id: 'test-id', _link: { _Page: { items } } } },
  });

  const sentQuery = () => mockRequest.mock.calls[0][0] as string;

  beforeEach(() => {
    client = new GraphClient('test-key');
    mockRequest = vi.spyOn(client, 'request');
  });

  test.each([
    ['without sort', undefined],
    ['with an empty sort', []],
  ])('defaults to the CMS sort order %s, with key as tie-breaker', async (_, sort) => {
    mockRequest.mockResolvedValueOnce(itemsResponse());

    await client.getItems({ key: 'parent-key' }, { sort });

    expect(sentQuery()).toContain(
      'orderBy: { _metadata: { sortOrder: ASC, key: ASC, locale: ASC } }',
    );
  });

  test('sorts ascending by a bare field name', async () => {
    mockRequest.mockResolvedValueOnce(itemsResponse());

    await client.getItems({ key: 'parent-key' }, { sort: 'displayName' });

    expect(sentQuery()).toContain(
      'orderBy: { _metadata: { displayName: ASC, key: ASC, locale: ASC } }',
    );
  });

  test('sorts by a field in the given direction', async () => {
    mockRequest.mockResolvedValueOnce(itemsResponse());

    await client.getItems(
      { key: 'parent-key' },
      { sort: { by: 'published', direction: 'DESC' } },
    );

    expect(sentQuery()).toContain(
      'orderBy: { _metadata: { published: DESC, key: ASC, locale: ASC } }',
    );
  });

  test('sorts by several keys in priority order', async () => {
    mockRequest.mockResolvedValueOnce(itemsResponse());

    await client.getItems(
      { key: 'parent-key' },
      { sort: [{ by: 'lastModified', direction: 'DESC' }, 'created'] },
    );

    expect(sentQuery()).toContain(
      'orderBy: { _metadata: { lastModified: DESC, created: ASC, key: ASC, locale: ASC } }',
    );
  });

  test('keeps only the first of a repeated field', async () => {
    mockRequest.mockResolvedValueOnce(itemsResponse());

    await client.getItems(
      { key: 'parent-key' },
      { sort: ['displayName', { by: 'displayName', direction: 'DESC' }] },
    );

    expect(sentQuery()).toContain(
      'orderBy: { _metadata: { displayName: ASC, key: ASC, locale: ASC } }',
    );
  });

  test('returns items in the order Graph sends them', async () => {
    mockRequest.mockResolvedValueOnce(
      itemsResponse([
        { _metadata: { key: 'a', sortOrder: null } },
        { _metadata: { key: 'b', sortOrder: 2 } },
        { _metadata: { key: 'c', sortOrder: 1 } },
      ]),
    );

    const result = await client.getItems({ key: 'parent-key' });

    expect(result?.map(item => item._metadata?.key)).toEqual(['a', 'b', 'c']);
  });

  test('selects published in the item metadata', async () => {
    mockRequest.mockResolvedValueOnce(itemsResponse());

    await client.getItems({ key: 'parent-key' });

    expect(sentQuery()).toContain('published');
  });

  test('rejects a field it cannot sort by', async () => {
    const sort = { by: 'heading: ASC } x', direction: 'ASC' } as never;

    await expect(client.getItems({ key: 'parent-key' }, { sort })).rejects.toThrow(
      'Invalid sort field "heading: ASC } x"',
    );
    expect(mockRequest).not.toHaveBeenCalled();
  });

  test('rejects a direction that is not ASC or DESC', async () => {
    const sort = { by: 'published', direction: 'DESC } } x: _Content {' } as never;

    await expect(client.getItems({ key: 'parent-key' }, { sort })).rejects.toThrow(
      'Invalid sort direction for "published"',
    );
    expect(mockRequest).not.toHaveBeenCalled();
  });
});

describe('GraphClient.getItems() paging', () => {
  let client: GraphClient;
  let mockRequest: MockInstance<GraphClient['request']>;

  const children = (from: number, count: number) =>
    Array.from({ length: count }, (_, index) => ({
      _metadata: { key: `child-${from + index}` },
    }));

  const pageResponse = (total: number, items: object[]) => ({
    _Content: { item: { _id: 'test-id', _link: { _Page: { total, items } } } },
  });

  const sentPages = () =>
    mockRequest.mock.calls.map(([, variables]) => ({
      skip: variables?.skip,
      limit: variables?.limit,
    }));

  beforeEach(() => {
    client = new GraphClient('test-key');
    mockRequest = vi.spyOn(client, 'request');
  });

  test('asks only for published children unless the reference names a version', async () => {
    mockRequest.mockResolvedValue(pageResponse(0, []));

    await client.getItems({ key: 'parent-key' });
    await client.getItems({ key: 'parent-key', version: '3' });

    const [published, versioned] = mockRequest.mock.calls.map(([query]) => query);
    expect(published).toContain(
      '_Page(locale: $locale, where: { _metadata: { status: { eq: "Published" } } }, orderBy:',
    );
    expect(versioned).toContain('_Page(locale: $locale, orderBy:');
  });

  test('asks for pages of 100 children', async () => {
    mockRequest.mockResolvedValueOnce(pageResponse(3, children(0, 3)));

    const result = await client.getItems({ key: 'parent-key' });

    expect(sentPages()).toEqual([{ skip: 0, limit: 100 }]);
    expect(result).toHaveLength(3);
  });

  test('fetches every page when there are more than 100 children', async () => {
    mockRequest
      .mockResolvedValueOnce(pageResponse(250, children(0, 100)))
      .mockResolvedValueOnce(pageResponse(250, children(100, 100)))
      .mockResolvedValueOnce(pageResponse(250, children(200, 50)));

    const result = await client.getItems({ key: 'parent-key' });

    expect(sentPages()).toEqual([
      { skip: 0, limit: 100 },
      { skip: 100, limit: 100 },
      { skip: 200, limit: 100 },
    ]);
    expect(result?.map(it => it._metadata?.key)).toEqual(
      children(0, 250).map(it => it._metadata.key),
    );
  });

  test('stops at the limit', async () => {
    mockRequest
      .mockResolvedValueOnce(pageResponse(300, children(0, 100)))
      .mockResolvedValueOnce(pageResponse(300, children(100, 50)));

    const result = await client.getItems({ key: 'parent-key' }, { limit: 150 });

    expect(sentPages()).toEqual([
      { skip: 0, limit: 100 },
      { skip: 100, limit: 50 },
    ]);
    expect(result).toHaveLength(150);
  });

  test('makes one request for a limit within a page', async () => {
    mockRequest.mockResolvedValueOnce(pageResponse(40, children(0, 5)));

    await client.getItems({ key: 'parent-key' }, { limit: 5 });

    expect(sentPages()).toEqual([{ skip: 0, limit: 5 }]);
  });

  test('declares the paging variables in the query', async () => {
    mockRequest.mockResolvedValueOnce(pageResponse(0, []));

    await client.getItems({ key: 'parent-key' });

    const query = mockRequest.mock.calls[0][0];
    expect(query).toContain('$limit: Int, $skip: Int');
    expect(query).toContain('limit: $limit, skip: $skip');
    expect(query).toContain('total');
  });

  test('returns null without fetching more pages when the parent does not exist', async () => {
    mockRequest.mockResolvedValueOnce({
      _Content: { item: { _id: null, _link: { _Page: { total: 0, items: [] } } } },
    });

    expect(await client.getItems({ key: 'missing' })).toBeNull();
    expect(mockRequest).toHaveBeenCalledOnce();
  });

  test.each([0, -1, 1.5, Number.NaN])('rejects a limit of %s', async limit => {
    await expect(client.getItems({ key: 'parent-key' }, { limit })).rejects.toThrow(
      'expected a positive integer',
    );
    expect(mockRequest).not.toHaveBeenCalled();
  });
});

describe('GraphClient.getPreviewContent() query options', () => {
  let client: GraphClient;
  let mockRequest: MockInstance<GraphClient['request']>;

  const previewParams = {
    preview_token: 'test-token',
    key: '880777d5a2824399b07e93e3ca70668e',
    ctx: 'edit',
    ver: '123',
    loc: 'en',
  };

  beforeEach(() => {
    client = new GraphClient('test-key');
    mockRequest = vi.spyOn(client, 'request');
  });

  test('uses global slot by default', async () => {
    const customClient = new GraphClient('test-key', { query: { slot: 'New' } });
    const customMockRequest = vi.spyOn(customClient, 'request');

    customMockRequest
      .mockResolvedValueOnce({
        _Content: {
          item: {
            _metadata: { types: ['Page'] },
          },
        },
        damAssetType: null,
      })
      .mockResolvedValueOnce({
        _Content: {
          item: {
            __typename: 'Page',
            Page__title: 'Test',
          },
        },
      });

    await customClient.getPreviewContent(previewParams);

    // Both calls should use global config: cache=false, slot='New'
    expect(customMockRequest).toHaveBeenNthCalledWith(
      1,
      expect.any(String),
      expect.any(Object),
      'test-token',
      false,
      'New',
      true,
    );
    expect(customMockRequest).toHaveBeenNthCalledWith(
      2,
      expect.any(String),
      expect.any(Object),
      'test-token',
      false,
      'New',
      true,
    );
  });

  test('per-request options override global config', async () => {
    const customClient = new GraphClient('test-key', { query: { slot: 'Current' } });
    const customMockRequest = vi.spyOn(customClient, 'request');

    customMockRequest
      .mockResolvedValueOnce({
        _Content: {
          item: {
            _metadata: { types: ['Page'] },
          },
        },
        damAssetType: null,
      })
      .mockResolvedValueOnce({
        _Content: {
          item: {
            __typename: 'Page',
            Page__title: 'Test',
          },
        },
      });

    await customClient.getPreviewContent(previewParams, { slot: 'New' });

    expect(customMockRequest).toHaveBeenNthCalledWith(
      2,
      expect.any(String),
      expect.any(Object),
      'test-token',
      false,
      'New', // slot overridden
      true,
    );
  });

  test('cache is always false for preview', async () => {
    mockRequest
      .mockResolvedValueOnce({
        _Content: {
          item: {
            _metadata: { types: ['Page'] },
          },
        },
        damAssetType: null,
      })
      .mockResolvedValueOnce({
        _Content: {
          item: {
            __typename: 'Page',
            Page__title: 'Test',
          },
        },
      });

    await client.getPreviewContent(previewParams, { cache: true });

    // cache should still be false regardless of options
    expect(mockRequest).toHaveBeenNthCalledWith(
      2,
      expect.any(String),
      expect.any(Object),
      'test-token',
      false, // always false for preview
      undefined,
      true,
    );
  });
});
