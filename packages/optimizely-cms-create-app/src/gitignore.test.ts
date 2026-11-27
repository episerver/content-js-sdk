import { execSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ensureGitIgnored } from './gitignore.js';

let dir: string;

const gitignorePath = () => path.join(dir, '.gitignore');
const readGitignore = () => fs.readFileSync(gitignorePath(), 'utf-8');
const writeGitignore = (content: string) => fs.writeFileSync(gitignorePath(), content);
const initRepo = () => execSync('git init -q', { cwd: dir, stdio: 'ignore' });

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cms-create-app-gitignore-'));
});

afterEach(() => {
  fs.rmSync(dir, { recursive: true, force: true });
});

describe('ensureGitIgnored outside a git repo', () => {
  it('creates a .gitignore when there is none', () => {
    expect(ensureGitIgnored(dir, '.env')).toBe(true);
    expect(readGitignore()).toBe('.env\n');
  });

  it('appends on a new line when the file does not end with one', () => {
    writeGitignore('/node_modules');

    expect(ensureGitIgnored(dir, '.env')).toBe(true);
    expect(readGitignore()).toBe('/node_modules\n.env\n');
  });

  it.each(['.env', '/.env', '.env*', '  /.env*  ', '.env\r'])('keeps the file when it has the rule %j', rule => {
    writeGitignore(`/node_modules\n${rule}\n`);

    expect(ensureGitIgnored(dir, '.env')).toBe(false);
    expect(readGitignore()).toBe(`/node_modules\n${rule}\n`);
  });
});

describe('ensureGitIgnored inside a git repo', () => {
  beforeEach(initRepo);

  it('relies on git for patterns the literal check would miss', () => {
    writeGitignore('.e*\n');

    expect(ensureGitIgnored(dir, '.env')).toBe(false);
    expect(readGitignore()).toBe('.e*\n');
  });

  it('honours a rule from a parent directory', () => {
    const app = path.join(dir, 'app');

    writeGitignore('.env\n');
    fs.mkdirSync(app);

    expect(ensureGitIgnored(app, '.env')).toBe(false);
    expect(fs.existsSync(path.join(app, '.gitignore'))).toBe(false);
  });

  it('appends when git does not ignore the entry', () => {
    writeGitignore('/node_modules\n');

    expect(ensureGitIgnored(dir, '.env')).toBe(true);
    expect(readGitignore()).toBe('/node_modules\n.env\n');
  });
});
