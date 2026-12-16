import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  contentTypeTarget,
  encodeAnnotationId,
  patchAnnotation,
} from '../annotationClient.js';

const connection = {
  gatewayUrl: 'https://opal.example.com',
  token: 'secret-token',
  instanceId: 'inst-1',
  sourceId: 'src 1',
};
const target = contentTypeTarget('Hero');

const reply = (status: number, body: object = {}, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers });

let fetchMock: ReturnType<typeof vi.fn>;
beforeEach(() => {
  fetchMock = vi.fn();
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

const sent = () => {
  const [url, init] = fetchMock.mock.calls[0];
  return {
    url: url as URL,
    init: init as RequestInit,
    body: JSON.parse(init.body as string),
  };
};

describe('encodeAnnotationId', () => {
  it('encodes the target as unpadded base64url', () => {
    expect(encodeAnnotationId(target)).toBe('Y21zOi8vY29udGVudFR5cGUvSGVybw');
  });

  it.each(['', 'has space', 'ünïcode', 'x'.repeat(513)])('rejects %j', bad => {
    expect(() => encodeAnnotationId(bad)).toThrow();
  });
});

describe('patchAnnotation request', () => {
  it('sends an authenticated merge patch with origin=sdk and no take_ownership', async () => {
    fetchMock.mockResolvedValue(reply(201, {}, { ETag: '"1"' }));
    await patchAnnotation(connection, { target, patch: { instructions: 'Use on top' } });

    const { url, init } = sent();
    expect(url.pathname).toBe(
      '/instructions-service/api/v1/design-systems/sources/src%201/annotations/Y21zOi8vY29udGVudFR5cGUvSGVybw',
    );
    expect(url.searchParams.get('origin')).toBe('sdk');
    expect(url.searchParams.has('take_ownership')).toBe(false);
    expect(url.href).not.toContain('secret-token');
    expect(init.method).toBe('PATCH');
    expect(init.headers).toMatchObject({
      Authorization: 'Bearer secret-token',
      'X-Instance-Id': 'inst-1',
      'Content-Type': 'application/merge-patch+json',
    });
  });

  it('omits fields that are not set, and keeps null and label order', async () => {
    fetchMock.mockResolvedValue(reply(200));
    await patchAnnotation(connection, { target, patch: { instructions: 'x' } });
    expect(sent().body).toEqual({ instructions: 'x' });
    expect('labels' in sent().body).toBe(false);

    fetchMock.mockClear().mockResolvedValue(reply(200));
    await patchAnnotation(connection, { target, patch: { labels: null } });
    expect(fetchMock.mock.calls[0][1].body).toBe('{"labels":null}');

    fetchMock.mockClear().mockResolvedValue(reply(200));
    const labels = ['ads://label/role/hero', 'ads://label/intent/introduce'];
    await patchAnnotation(connection, { target, patch: { labels } });
    expect(sent().body.labels).toEqual(labels);
  });

  it('does not forward fields outside the three wire fields', async () => {
    fetchMock.mockResolvedValue(reply(200));
    await patchAnnotation(connection, {
      target,
      patch: {
        instructions: 'x',
        origin: 'ads',
      } as never,
    });
    expect(sent().body).toEqual({ instructions: 'x' });
  });

  it('sets take_ownership only when asked', async () => {
    fetchMock.mockResolvedValue(reply(200));
    await patchAnnotation(connection, {
      target,
      patch: { instructions: 'x' },
      takeOwnership: true,
    });
    expect(sent().url.searchParams.get('take_ownership')).toBe('true');
  });

  it('refuses an empty patch, long instructions and a non-https gateway before any request', async () => {
    await expect(
      patchAnnotation(connection, { target, patch: {} }),
    ).rejects.toMatchObject({
      kind: 'invalid',
    });
    await expect(
      patchAnnotation(connection, { target, patch: { instructions: 'x'.repeat(4001) } }),
    ).rejects.toMatchObject({ kind: 'invalid' });
    await expect(
      patchAnnotation(
        { ...connection, gatewayUrl: 'http://opal.example.com' },
        {
          target,
          patch: {
            labels: null,
          },
        },
      ),
    ).rejects.toMatchObject({ kind: 'invalid' });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('patchAnnotation result', () => {
  it('tells created from updated and returns the ETag', async () => {
    fetchMock.mockResolvedValueOnce(reply(201, {}, { ETag: '"1"' }));
    expect(
      await patchAnnotation(connection, { target, patch: { labels: null } }),
    ).toEqual({
      outcome: 'created',
      etag: '"1"',
    });
    fetchMock.mockResolvedValueOnce(reply(200, {}, { ETag: '"2"' }));
    expect(
      await patchAnnotation(connection, { target, patch: { labels: null } }),
    ).toEqual({
      outcome: 'updated',
      etag: '"2"',
    });
  });
});

/** The error a promise rejects with */
const caught = async (promise: Promise<unknown>): Promise<Error & { kind: string }> => {
  try {
    await promise;
  } catch (error) {
    return error as Error & { kind: string };
  }
  throw new Error('Expected the promise to reject');
};

describe('patchAnnotation errors', () => {
  const fails = (status: number, body: object = {}) => {
    fetchMock.mockResolvedValue(reply(status, body));
    return patchAnnotation(connection, { target, patch: { instructions: 'x' } });
  };

  it('maps 401 and 403 to auth', async () => {
    await expect(fails(401)).rejects.toMatchObject({ kind: 'auth' });
    await expect(fails(403)).rejects.toMatchObject({ kind: 'auth' });
  });

  it('maps 404 to source-not-found, naming the source', async () => {
    await expect(fails(404)).rejects.toMatchObject({
      kind: 'source-not-found',
      message: expect.stringContaining('src 1'),
    });
  });

  it('names the owner on an ownership conflict', async () => {
    await expect(
      fails(409, {
        detail: { code: 'annotation_owned_by_other_origin', owner: 'ads', origin: 'sdk' },
      }),
    ).rejects.toMatchObject({ kind: 'owned-by-other-origin', owner: 'ads' });
  });

  it('tells a contended write from an ownership conflict', async () => {
    await expect(
      fails(409, { detail: { code: 'annotation_write_contended' } }),
    ).rejects.toMatchObject({ kind: 'contended' });
  });

  it('lists every invalid label with the taxonomy version', async () => {
    const error = await caught(
      fails(422, {
        detail: {
          code: 'annotation_labels_invalid',
          taxonomy_version: '0.0.1',
          errors: [
            'unknown label ads://label/role/nope',
            { axis: 'intent', problem: 'required' },
          ],
        },
      }),
    );
    expect(error.kind).toBe('invalid-labels');
    expect(error.message).toContain('0.0.1');
    expect(error.message).toContain('ads://label/role/nope');
    expect(error.message).toContain('"axis":"intent"');
  });

  it('maps 5xx and network failures to unavailable, without leaking the token', async () => {
    await expect(fails(503)).rejects.toMatchObject({ kind: 'unavailable' });

    fetchMock.mockRejectedValue(new TypeError('fetch failed'));
    const error = await caught(
      patchAnnotation(connection, { target, patch: { instructions: 'x' } }),
    );
    expect(error.kind).toBe('unavailable');
    expect(error.message).not.toContain('secret-token');
  });

  it('maps 429 to unavailable, so the run stops', async () => {
    await expect(fails(429)).rejects.toMatchObject({ kind: 'unavailable' });
  });

  it('shows why a redirect failed', async () => {
    fetchMock.mockRejectedValue(
      new TypeError('fetch failed', { cause: new Error('unexpected redirect') }),
    );
    await expect(
      patchAnnotation(connection, { target, patch: { instructions: 'x' } }),
    ).rejects.toThrow(/unexpected redirect/);
  });

  it('survives a non-JSON error body', async () => {
    fetchMock.mockResolvedValue(
      new Response('<html>bad gateway</html>', { status: 502 }),
    );
    await expect(
      patchAnnotation(connection, { target, patch: { instructions: 'x' } }),
    ).rejects.toMatchObject({ kind: 'unavailable' });
  });
});
