import fs from 'node:fs';
import path from 'node:path';
import type { Framework, PackageManager } from './types.js';
import { FRAMEWORKS } from './registry.js';

/** The framework of the project in `dir`, from its package.json dependencies, or null. */
export function detectFramework(dir: string): Framework | null {
  const packageJsonPath = path.join(dir, 'package.json');
  if (!fs.existsSync(packageJsonPath)) return null;

  try {
    const packageJson = JSON.parse(fs.readFileSync(packageJsonPath, 'utf-8'));
    const dependencies = { ...packageJson.dependencies, ...packageJson.devDependencies };

    return FRAMEWORKS.find(it => it.detectPackage in dependencies)?.key ?? null;
  } catch {
    return null;
  }
}

/** The package manager of the project in `dir`, from its lock file. Defaults to npm. */
export function detectPackageManager(dir: string): PackageManager {
  if (fs.existsSync(path.join(dir, 'pnpm-lock.yaml'))) return 'pnpm';
  if (fs.existsSync(path.join(dir, 'yarn.lock'))) return 'yarn';
  return 'npm';
}

/** Whether `dir` holds a package.json. */
export const isExistingProject = (dir: string): boolean =>
  fs.existsSync(path.join(dir, 'package.json'));
