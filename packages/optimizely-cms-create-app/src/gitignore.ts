import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

// Literal fallback outside a git repo; git itself resolves every other pattern
const hasLiteralRule = (content: string, entry: string) => {
  const rules = [entry, `/${entry}`, `${entry}*`, `/${entry}*`];

  return content.split(/\r?\n/).some(line => rules.includes(line.trim()));
};

// --no-index also answers for files git already tracks
const gitCheckIgnore = (dir: string, entry: string): boolean | undefined => {
  const { status } = spawnSync('git', ['check-ignore', '-q', '--no-index', '--', entry], { cwd: dir, stdio: 'ignore' });

  return status === 0 ? true : status === 1 ? false : undefined;
};

/** Appends `entry` to the .gitignore in `dir`, creating the file if needed, unless it is already ignored. Returns whether the file changed. */
export function ensureGitIgnored(dir: string, entry: string): boolean {
  const gitignorePath = path.join(dir, '.gitignore');
  const content = fs.existsSync(gitignorePath) ? fs.readFileSync(gitignorePath, 'utf-8') : '';
  const ignored = gitCheckIgnore(dir, entry) ?? hasLiteralRule(content, entry);

  if (ignored) return false;

  const separator = content && !content.endsWith('\n') ? '\n' : '';

  fs.appendFileSync(gitignorePath, `${separator}${entry}\n`);
  return true;
}
