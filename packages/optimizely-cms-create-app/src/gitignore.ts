import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

// Literal fallback outside a git repo; like git, the last matching rule (or its `!` negation) wins
function hasLiteralRule(content: string, entry: string) {
  const rules = [entry, `/${entry}`, `${entry}*`, `/${entry}*`];
  const lastMatch = content
    .split('\n')
    .map(line => line.trim())
    .findLast(line => rules.includes(line.replace(/^!/, '')));

  return lastMatch !== undefined && !lastMatch.startsWith('!');
}

// --no-index also answers for files git already tracks
function gitCheckIgnore(dir: string, entry: string): boolean | undefined {
  const { status } = spawnSync('git', ['check-ignore', '-q', '--no-index', '--', entry], {
    cwd: dir,
    stdio: 'ignore',
  });

  return status === 0 || status === 1 ? status === 0 : undefined;
}

/**
 * Appends `entry` to the .gitignore in `dir`, creating the file if needed,
 * unless it is already ignored. Returns whether the file changed.
 */
export function ensureGitIgnored(dir: string, entry: string): boolean {
  const gitignorePath = path.join(dir, '.gitignore');
  const content =
    fs.existsSync(gitignorePath) ? fs.readFileSync(gitignorePath, 'utf-8') : '';
  const isIgnored = gitCheckIgnore(dir, entry) ?? hasLiteralRule(content, entry);

  if (isIgnored) return false;

  const separator = content && !content.endsWith('\n') ? '\n' : '';

  fs.appendFileSync(gitignorePath, `${separator}${entry}\n`);
  return true;
}
