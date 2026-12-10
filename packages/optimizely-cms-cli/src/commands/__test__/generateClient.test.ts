import { describe, expect, test } from 'vitest';
import { join } from 'node:path';
import type { ContentTypes } from '@optimizely/cms-sdk';
import { generateClientFile } from '../generate/client.js';

type Source = ReturnType<typeof source>;

const root = join('/project');
const outputDir = join(root, 'lib');

const source = (
  file: string,
  exportName: string,
  { key, baseType = '_page' }: { key: string; baseType?: string },
) => ({
  file,
  exportName,
  // Only the fields generateClientFile reads
  contentType: { key, baseType } as unknown as ContentTypes.AnyContentType,
});

const generate = (sources: Source[], filter?: string) =>
  generateClientFile(sources, { outputDir, configDir: root, filter });

const contentOf = (sources: Source[], filter?: string) =>
  generate(sources, filter).content;

describe('generateClientFile', () => {
  test('imports each content type and adds it to the client', () => {
    const output = contentOf([
      source('./components/Article.tsx', 'ArticleContentType', { key: 'Article' }),
    ]);

    expect(output).toContain(
      "import { ArticleContentType } from '../components/Article';",
    );
    expect(output).toContain('article: ArticleContentType,');
  });

  test('returns every client entry, built-ins included', () => {
    const { entries } = generate([
      source('./components/Article.tsx', 'ArticleContentType', { key: 'Article' }),
    ]);

    expect(entries.map(it => `${it.clientKey} → ${it.label}`)).toEqual([
      'blank_experience → BlankExperience (built-in)',
      'blank_section → BlankSection (built-in)',
      'article → Article (./components/Article.tsx)',
    ]);
  });

  test('keeps only the first source of a content type re-exported by a barrel file', () => {
    const output = contentOf([
      source('./components/Article.tsx', 'ArticleContentType', { key: 'Article' }),
      source('./components/index.ts', 'ArticleContentType', { key: 'Article' }),
    ]);

    expect(output).toContain("from '../components/Article';");
    expect(output).not.toContain("from '../components/index';");
    expect(output.match(/article:/g)).toHaveLength(1);
  });

  test('aliases a default export to a name derived from the content type key', () => {
    const output = contentOf([
      source('./components/Article.tsx', 'default', { key: 'Article' }),
    ]);

    expect(output).toContain(
      "import { default as ArticleContentType } from '../components/Article';",
    );
    expect(output).toContain('article: ArticleContentType,');
  });

  test('fails when two content types are exported under the same name', () => {
    const run = () =>
      generate([
        source('./a/Hero.tsx', 'Hero', { key: 'Hero' }),
        source('./b/Hero.tsx', 'Hero', { key: 'HeroBanner' }),
      ]);

    expect(run).toThrow(
      '"Hero" is used by Hero (./a/Hero.tsx) and HeroBanner (./b/Hero.tsx)',
    );
  });

  test('fails when a content type uses a reserved name', () => {
    const run = () =>
      generate([source('./components/Client.tsx', 'getClient', { key: 'Client' })]);

    expect(run).toThrow(
      '"getClient" is reserved, used by Client (./components/Client.tsx)',
    );
  });

  test('fails when no content types are found', () => {
    expect(() => generate([])).toThrow(
      'No content types found in the configured component paths',
    );
  });

  test('fails when no content types match the filter', () => {
    const run = () =>
      generate(
        [source('./components/Article.tsx', 'ArticleContentType', { key: 'Article' })],
        '_pgae',
      );

    expect(run).toThrow("No content types found with baseType '_pgae'");
  });

  test('includes the built-in types only when they match the filter', () => {
    const sources = [
      source('./components/Article.tsx', 'ArticleContentType', { key: 'Article' }),
    ];

    const unfiltered = contentOf(sources);
    const pagesOnly = contentOf(sources, '_page');

    expect(unfiltered).toContain('blank_experience: BlankExperienceContentType,');
    expect(unfiltered).toContain('blank_section: BlankSectionContentType,');
    expect(pagesOnly).not.toContain('BlankExperienceContentType');
    expect(pagesOnly).not.toContain('BlankSectionContentType');
    expect(pagesOnly).toContain(
      "import { getClient, createTypedClient } from '@optimizely/cms-sdk';",
    );
  });

  test('replaces a built-in type with a user type of the same key', () => {
    const output = contentOf([
      source('./components/BlankExperience.tsx', 'BlankExperienceContentType', {
        key: 'BlankExperience',
        baseType: '_experience',
      }),
    ]);

    expect(output).toContain(
      "import { BlankExperienceContentType } from '../components/BlankExperience';",
    );
    expect(output).toContain(
      "import { getClient, createTypedClient, BlankSectionContentType } from '@optimizely/cms-sdk';",
    );
    expect(output.match(/blank_experience:/g)).toHaveLength(1);
  });

  test('fails when two content types map to the same client key', () => {
    const run = () =>
      generate([
        source('./a.tsx', 'BlogPage', { key: 'BlogPage' }),
        source('./b.tsx', 'BlogPageAlt', { key: 'Blog_Page' }),
      ]);

    expect(run).toThrow(
      '"blog_page" is used by BlogPage (./a.tsx) and Blog_Page (./b.tsx)',
    );
  });

  test('fails when a user type maps to a built-in client key', () => {
    const run = () =>
      generate([
        source('./a.tsx', 'MyBlank', { key: 'Blank_Section', baseType: '_section' }),
      ]);

    expect(run).toThrow(
      '"blank_section" is used by BlankSection (built-in) and Blank_Section (./a.tsx)',
    );
  });
});
