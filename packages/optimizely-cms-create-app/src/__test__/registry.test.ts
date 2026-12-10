import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { FRAMEWORKS, TEMPLATES, TEMPLATE_NAMES, getFrameworkLabel } from '../registry.js';

const MONOREPO_ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '..',
  '..',
  '..',
  '..',
);

const frameworkKeys = FRAMEWORKS.map(it => it.key);

const readGitignoreLines = (source: string) =>
  fs
    .readFileSync(path.join(MONOREPO_ROOT, source, '.gitignore'), 'utf-8')
    .split('\n')
    .map(it => it.trim());

describe('getFrameworkLabel', () => {
  it.each([
    ['nextjs', 'Next.js'],
    ['tanstack', 'TanStack Start'],
  ])('%s → %s', (key, label) => expect(getFrameworkLabel(key)).toBe(label));

  it('falls back to the key for an unknown framework', () =>
    expect(getFrameworkLabel('remix')).toBe('remix'));
});

describe('registry', () => {
  it('has unique framework keys and template names', () => {
    expect(new Set(frameworkKeys).size).toBe(FRAMEWORKS.length);
    expect(new Set(TEMPLATE_NAMES).size).toBe(TEMPLATES.length);
  });

  it('references only registered frameworks from templates', () =>
    expect(frameworkKeys).toEqual(
      expect.arrayContaining(TEMPLATES.map(it => it.framework)),
    ));

  // Generated projects get only the template's own .gitignore, not the monorepo root's
  it.each(TEMPLATES.map(it => [it.name, it.source]))(
    '%s source ships a .gitignore covering .env and node_modules',
    (_, source) =>
      expect(readGitignoreLines(source)).toEqual(
        expect.arrayContaining([
          expect.stringMatching(/^\/?\.env\*?$/),
          expect.stringMatching(/^\/?node_modules\/?$/),
        ]),
      ),
  );

  it('offers at least one template per framework', () =>
    expect(TEMPLATES.map(it => it.framework)).toEqual(
      expect.arrayContaining(frameworkKeys),
    ));

  it('lists TEMPLATE_NAMES in TEMPLATES order', () =>
    expect(TEMPLATE_NAMES).toEqual(TEMPLATES.map(it => it.name)));

  // createFreshProject names the missing tool via createCommand.split(' ')[1]
  it('runs every create command through npx', () => {
    for (const framework of FRAMEWORKS) {
      expect(framework.createCommand).toMatch(/^npx \S+/);
    }
  });
});
