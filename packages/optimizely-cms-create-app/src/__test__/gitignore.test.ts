import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ensureGitIgnored } from '../gitignore.js';

vi.mock('node:child_process', () => ({ spawnSync: vi.fn() }));

// check-ignore exits 0 when ignored, 1 when not, 128 outside a repo; null means git is missing
const NOT_A_REPO = 128;

let dir: string;

const gitignorePath = () => path.join(dir, '.gitignore');
const readGitignore = () => fs.readFileSync(gitignorePath(), 'utf-8');
const writeGitignore = (content: string) => fs.writeFileSync(gitignorePath(), content);
// Only the field ensureGitIgnored reads
const gitExits = (status: number | null) =>
  vi
    .mocked(spawnSync)
    .mockReturnValue({ status } as unknown as ReturnType<typeof spawnSync>);

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cms-create-app-gitignore-'));
});

afterEach(() => {
  vi.mocked(spawnSync).mockReset();
  fs.rmSync(dir, { recursive: true, force: true });
});

describe('ensureGitIgnored', () => {
  it('asks git about the entry from the project directory', () => {
    gitExits(0);

    ensureGitIgnored(dir, '.env');

    expect(spawnSync).toHaveBeenCalledWith(
      'git',
      ['check-ignore', '-q', '--no-index', '--', '.env'],
      { cwd: dir, stdio: 'ignore' },
    );
  });

  it("trusts git's answer that the entry is ignored", () => {
    gitExits(0);
    writeGitignore('/node_modules\n');

    expect(ensureGitIgnored(dir, '.env')).toBe(false);
    expect(readGitignore()).toBe('/node_modules\n');
  });

  it("trusts git's answer that the entry is not ignored, even with a matching line", () => {
    gitExits(1);
    writeGitignore('.env\n');

    expect(ensureGitIgnored(dir, '.env')).toBe(true);
    expect(readGitignore()).toBe('.env\n.env\n');
  });

  it.each([NOT_A_REPO, null])(
    'creates a .gitignore when there is none (git exit %s)',
    status => {
      gitExits(status);

      expect(ensureGitIgnored(dir, '.env')).toBe(true);
      expect(readGitignore()).toBe('.env\n');
    },
  );

  it('appends on a new line when the file does not end with one', () => {
    gitExits(NOT_A_REPO);
    writeGitignore('/node_modules');

    expect(ensureGitIgnored(dir, '.env')).toBe(true);
    expect(readGitignore()).toBe('/node_modules\n.env\n');
  });

  it.each(['.env', '/.env', '.env*', '  /.env*  ', '.env\r'])(
    'falls back to the literal rule %j outside a repo',
    rule => {
      gitExits(NOT_A_REPO);
      writeGitignore(`/node_modules\n${rule}\n`);

      expect(ensureGitIgnored(dir, '.env')).toBe(false);
      expect(readGitignore()).toBe(`/node_modules\n${rule}\n`);
    },
  );

  it.each([
    ['.env*\n!.env\n', true],
    ['!.env\n.env\n', false],
  ])('lets the last matching rule win outside a repo (%j)', (content, appended) => {
    gitExits(NOT_A_REPO);
    writeGitignore(content);

    expect(ensureGitIgnored(dir, '.env')).toBe(appended);
    expect(readGitignore()).toBe(appended ? `${content}.env\n` : content);
  });

  it('appends outside a repo when only a longer name is listed', () => {
    gitExits(NOT_A_REPO);
    writeGitignore('.env.local\n');

    expect(ensureGitIgnored(dir, '.env')).toBe(true);
    expect(readGitignore()).toBe('.env.local\n.env\n');
  });
});
