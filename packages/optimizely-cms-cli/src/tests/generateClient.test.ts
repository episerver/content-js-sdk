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

  test('fails when no content types are found', () => {
    expect(() => generateClientFile([], outputDir, root)).toThrow(
      'No content types found in the configured component paths',
    );
  });

  test('fails when no content types match the filter', () => {
    const generate = () =>
      generateClientFile(
        [source('./components/Article.tsx', 'ArticleContentType', 'Article')],
        outputDir,
        root,
        '_pgae',
      );

    expect(generate).toThrow("No content types found with baseType '_pgae'");
  });

  test('includes the built-in types only when they match the filter', () => {
    const sources = [source('./components/Article.tsx', 'ArticleContentType', 'Article')];

    const unfiltered = generateClientFile(sources, outputDir, root);
    const pagesOnly = generateClientFile(sources, outputDir, root, '_page');

    expect(unfiltered).toContain('blank_experience: BlankExperienceContentType,');
    expect(unfiltered).toContain('blank_section: BlankSectionContentType,');
    expect(pagesOnly).not.toContain('BlankExperienceContentType');
    expect(pagesOnly).not.toContain('BlankSectionContentType');
    expect(pagesOnly).toContain(
      "import { getClient, createTypedClient } from '@optimizely/cms-sdk';",
    );
  });

  test('replaces a built-in type with a user type of the same key', () => {
    const output = generateClientFile(
      [
        {
          file: './components/BlankExperience.tsx',
          exportName: 'BlankExperienceContentType',
          contentType: { key: 'BlankExperience', baseType: '_experience' } as any,
        },
      ],
      outputDir,
      root,
    );

    expect(output).toContain(
      "import { BlankExperienceContentType } from '../components/BlankExperience';",
    );
    expect(output).toContain(
      "import { getClient, createTypedClient, BlankSectionContentType } from '@optimizely/cms-sdk';",
    );
    expect(output.match(/blank_experience:/g)).toHaveLength(1);
  });

  test('fails when two content types map to the same client key', () => {
    const generate = () =>
      generateClientFile(
        [
          source('./a.tsx', 'BlogPage', 'BlogPage'),
          source('./b.tsx', 'BlogPageAlt', 'Blog_Page'),
        ],
        outputDir,
        root,
      );

    expect(generate).toThrow(
      '"blog_page" is used by BlogPage (./a.tsx) and Blog_Page (./b.tsx)',
    );
  });

  test('fails when a user type maps to a built-in client key', () => {
    const generate = () =>
      generateClientFile(
        [
          {
            file: './a.tsx',
            exportName: 'MyBlank',
            contentType: { key: 'Blank_Section', baseType: '_section' } as any,
          },
        ],
        outputDir,
        root,
      );

    expect(generate).toThrow(
      '"blank_section" is used by BlankSection (built-in) and Blank_Section (./a.tsx)',
    );
  });
});
