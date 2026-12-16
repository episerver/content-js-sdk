import { describe, test, expect, vi, beforeEach, afterEach } from 'vitest';
import { mkdtemp, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import AnnotationsPush from '../annotations/push.js';
import {
  ExitError,
  componentSource,
  contentTypeDefinition,
  mockExit,
  printed,
  silenceConsole,
  writeProject,
} from '../../__test__/helpers.js';

const labels = { role: 'hero', intent: ['introduce'], contentType: ['heading'] };
const hero = contentTypeDefinition('Hero', {
  annotations: { instructions: 'Top of page', labels },
});
const banner = contentTypeDefinition('Banner', {
  annotations: { instructions: 'Promo strip' },
});
const plain = contentTypeDefinition('Plain');

const reply = (status: number, body: object = {}) =>
  new Response(JSON.stringify(body), { status });

describe('annotations push', () => {
  let tempDir: string;
  let fetchMock: ReturnType<typeof vi.fn>;
  let consoleSpies: ReturnType<typeof silenceConsole>;

  const run = (...args: string[]) => AnnotationsPush.run(args, import.meta.url);
  const writeConfig = (components: Array<Record<string, unknown>>) =>
    writeProject(
      tempDir,
      { components: ['./components/*.ts'] },
      { 'components/Types.ts': componentSource(components) },
    );
  const urls = () =>
    fetchMock.mock.calls.map(([url]) => decodeURIComponent((url as URL).pathname));

  beforeEach(async () => {
    vi.clearAllMocks();
    tempDir = await mkdtemp(join(tmpdir(), 'cli-annotations-'));
    fetchMock = vi.fn().mockResolvedValue(reply(201));
    vi.stubGlobal('fetch', fetchMock);
    vi.stubEnv('OPTIMIZELY_ADS_API_URL', 'https://opal.example.com');
    vi.stubEnv('OPTIMIZELY_ADS_TOKEN', 'secret-token');
    vi.stubEnv('OPTIMIZELY_ADS_INSTANCE_ID', 'inst-1');
    vi.stubEnv('OPTIMIZELY_ADS_SOURCE_ID', 'src-1');
    consoleSpies = silenceConsole();
    mockExit();
  });

  afterEach(async () => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
    await rm(tempDir, { recursive: true, force: true });
  });

  test('sends only the content types that declare annotations', async () => {
    const configPath = await writeConfig([hero, banner, plain]);

    await run(configPath);

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(urls().every(u => u.includes('/sources/src-1/annotations/'))).toBe(true);
    const bodies = fetchMock.mock.calls.map(([, init]) => JSON.parse(init.body));
    expect(bodies).toContainEqual({
      instructions: 'Top of page',
      labels: [
        'ads://label/role/hero',
        'ads://label/intent/introduce',
        'ads://label/contentType/heading',
      ],
    });
    expect(bodies).toContainEqual({ instructions: 'Promo strip' });
    expect(printed(consoleSpies.log)).toContain('Created 2, updated 0, failed 0');
  });

  test('says so and sends nothing when no annotations are declared', async () => {
    const configPath = await writeConfig([plain]);

    await run(configPath);

    expect(fetchMock).not.toHaveBeenCalled();
    expect(printed(consoleSpies.log)).toContain('No annotations declared');
  });

  test('dry run prints the payloads, sends nothing and needs no Opal settings', async () => {
    vi.unstubAllEnvs();
    const configPath = await writeConfig([hero]);

    await run(configPath, '--dryRun');

    expect(fetchMock).not.toHaveBeenCalled();
    expect(printed(consoleSpies.log)).toContain('cms://contentType/Hero');
    expect(printed(consoleSpies.log)).toContain('ads://label/role/hero');
  });

  test('dry run refuses what a real write would refuse', async () => {
    const tooLong = contentTypeDefinition('Long', {
      annotations: { instructions: 'x'.repeat(4001) },
    });
    const configPath = await writeConfig([hero, tooLong]);

    await expect(run(configPath, '--dryRun')).rejects.toThrow(ExitError);
    expect(printed(consoleSpies.error)).toContain('cms://contentType/Long');
    expect(printed(consoleSpies.log)).toContain(
      '1 annotation(s) would be sent, 1 refused',
    );
  });

  test('a gateway that is not https fails once, before any request', async () => {
    vi.stubEnv('OPTIMIZELY_ADS_API_URL', 'http://localhost:3058');
    const configPath = await writeConfig([hero, banner]);

    await expect(run(configPath)).rejects.toThrow(/must use https/);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  test('names the missing settings before sending anything', async () => {
    vi.stubEnv('OPTIMIZELY_ADS_TOKEN', '');
    const configPath = await writeConfig([hero]);

    await expect(run(configPath)).rejects.toThrow(/OPTIMIZELY_ADS_TOKEN/);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  test('reports an ownership conflict, carries on, and exits 1', async () => {
    fetchMock
      .mockResolvedValueOnce(
        reply(409, {
          detail: { code: 'annotation_owned_by_other_origin', owner: 'ads' },
        }),
      )
      .mockResolvedValueOnce(reply(200));
    const configPath = await writeConfig([hero, banner]);

    await expect(run(configPath)).rejects.toThrow(ExitError);

    expect(fetchMock).toHaveBeenCalledTimes(2);
    const errors = printed(consoleSpies.error);
    expect(errors).toContain('owned by "ads"');
    expect(errors).toContain('--takeOwnership');
    expect(printed(consoleSpies.log)).toContain('Created 0, updated 1, failed 1');
  });

  test('takes ownership only when asked', async () => {
    const configPath = await writeConfig([hero]);

    await run(configPath);
    expect((fetchMock.mock.calls[0][0] as URL).searchParams.has('take_ownership')).toBe(
      false,
    );

    await run(configPath, '--takeOwnership');
    expect((fetchMock.mock.calls[1][0] as URL).searchParams.get('take_ownership')).toBe(
      'true',
    );
  });

  test('stops at the first error that would repeat for every annotation', async () => {
    fetchMock.mockResolvedValue(reply(503));
    const configPath = await writeConfig([hero, banner]);

    await expect(run(configPath)).rejects.toThrow(ExitError);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(printed(consoleSpies.log)).toContain('not sent 1');
  });

  test('retries a contended write once', async () => {
    fetchMock
      .mockResolvedValueOnce(
        reply(409, { detail: { code: 'annotation_write_contended' } }),
      )
      .mockResolvedValueOnce(reply(200));
    const configPath = await writeConfig([hero]);

    await run(configPath);

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(printed(consoleSpies.log)).toContain('updated 1');
  });
});
