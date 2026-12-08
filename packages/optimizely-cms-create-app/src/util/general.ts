import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

/** Runs a shell command in `cwd`, showing its output only when `interactive`. */
export function exec(
  command: string,
  cwd: string,
  options?: { interactive?: boolean },
): void {
  execSync(command, { cwd, stdio: options?.interactive ? 'inherit' : 'pipe' });
}

/** Whether `name` is a valid project name: lowercase letters, numbers and hyphens. */
export const isValidProjectName = (name: string): boolean => /^[a-z0-9-]+$/.test(name);

/** Whether the package.json in `dir` defines `script` */
export function hasScript(dir: string, script: string): boolean {
  const packageJsonPath = path.join(dir, 'package.json');

  return (
    fs.existsSync(packageJsonPath) &&
    Boolean(JSON.parse(fs.readFileSync(packageJsonPath, 'utf-8')).scripts?.[script])
  );
}
