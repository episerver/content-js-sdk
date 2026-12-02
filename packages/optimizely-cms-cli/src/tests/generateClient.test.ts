import { describe, expect, test } from 'vitest';
import { join } from 'node:path';
import { generateClientFile } from '../commands/generate/client.js';

const root = join('/project');
const outputDir = join(root, 'lib');

const source = (file: string, exportName: string, key: string) => ({
  file,
  exportName,
  contentType: { key, baseType: '_page' } as any,
});

describe('generateClientFile', () => {
  test('imports each content type and adds it to the client', () => {
    const output = generateClientFile(
      [source('./components/Article.tsx', 'ArticleContentType', 'Article')],
      outputDir,
      root,
    );

    expect(output).toContain(
      "import { ArticleContentType } from '../components/Article';",
    );
    expect(output).toContain('article: ArticleContentType,');
  });

  test('keeps only the first source of a content type re-exported by a barrel file', () => {
    const output = generateClientFile(
      [
        source('./components/Article.tsx', 'ArticleContentType', 'Article'),
        source('./components/index.ts', 'ArticleContentType', 'Article'),
      ],
      outputDir,
      root,
    );

    expect(output).toContain("from '../components/Article';");
    expect(output).not.toContain("from '../components/index';");
    expect(output.match(/article:/g)).toHaveLength(1);
  });

  test('aliases a default export to a name derived from the content type key', () => {
    const output = generateClientFile(
      [source('./components/Article.tsx', 'default', 'Article')],
      outputDir,
      root,
    );

    expect(output).toContain(
      "import { default as ArticleContentType } from '../components/Article';",
    );
    expect(output).toContain('article: ArticleContentType,');
  });

  test('fails when two content types are exported under the same name', () => {
    const generate = () =>
      generateClientFile(
        [
          source('./a/Hero.tsx', 'Hero', 'Hero'),
          source('./b/Hero.tsx', 'Hero', 'HeroBanner'),
        ],
        outputDir,
        root,
      );

    expect(generate).toThrow(
      '"Hero" is used by Hero (./a/Hero.tsx) and HeroBanner (./b/Hero.tsx)',
    );
  });

  test('fails when a content type uses a reserved name', () => {
    const generate = () =>
      generateClientFile(
        [source('./components/Client.tsx', 'getClient', 'Client')],
        outputDir,
        root,
      );

    expect(generate).toThrow(
      '"getClient" is reserved, used by Client (./components/Client.tsx)',
    );
  });
});
