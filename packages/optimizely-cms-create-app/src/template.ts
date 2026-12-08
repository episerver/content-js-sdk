import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { OptimizelyCreateAppError } from './error.js';
import { PACKAGES } from './registry.js';
import { toTargetName } from './packedNames.js';
import type { TemplateName } from './types.js';

const TEMPLATES_DIR = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '..',
  'templates',
);
const REGISTRY_URL = 'https://registry.npmjs.org';
const REGISTRY_TIMEOUT_MS = 5000;
const EXCLUDE = new Set([
  'node_modules',
  '.next',
  '.tanstack',
  'certificates',
  '.env',
  'next-env.d.ts',
  '.npmrc',
]);

/** The folder a template is copied from. */
export const getTemplateDir = (templateName: TemplateName): string =>
  path.join(TEMPLATES_DIR, templateName);

/** The folder with the files added to existing projects. */
export const getScaffoldDir = (): string => path.join(TEMPLATES_DIR, 'scaffold');

function copyDir(src: string, dest: string): void {
  fs.mkdirSync(dest, { recursive: true });

  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    if (EXCLUDE.has(entry.name)) continue;

    const srcPath = path.join(src, entry.name);
    const destPath = path.join(dest, toTargetName(entry.name));

    if (entry.isDirectory()) {
      copyDir(srcPath, destPath);
    } else {
      fs.copyFileSync(srcPath, destPath);
    }
  }
}

function normalizeEnvFile(dir: string): void {
  const candidates = ['.env.in', '.env.example', 'env.example', '.env.template'];
  for (const name of candidates) {
    const filePath = path.join(dir, name);
    if (fs.existsSync(filePath)) {
      fs.copyFileSync(filePath, path.join(dir, '.env'));
      if (name !== '.env.example') {
        fs.renameSync(filePath, path.join(dir, '.env.example'));
      }
      return;
    }
  }
}

async function fetchLatestVersion(name: string): Promise<string | undefined> {
  try {
    const response = await fetch(`${REGISTRY_URL}/${name}/latest`, {
      signal: AbortSignal.timeout(REGISTRY_TIMEOUT_MS),
    });
    if (!response.ok) return undefined;
    const { version } = (await response.json()) as { version?: string };
    return version;
  } catch {
    return undefined;
  }
}

async function fetchLatestVersions(): Promise<Record<string, string>> {
  const names = Object.values(PACKAGES).map(it => it.name);
  const versions = await Promise.all(names.map(fetchLatestVersion));

  return Object.fromEntries(
    names.flatMap((name, index) => (versions[index] ? [[name, versions[index]]] : [])),
  );
}

// Packages missing from `versions` keep the range bundled at build time
const withLatestVersions = (
  dependencies: Record<string, string> | undefined,
  versions: Record<string, string>,
): Record<string, string> | undefined =>
  dependencies &&
  Object.fromEntries(
    Object.entries(dependencies).map(([name, range]) => [
      name,
      versions[name] ? `^${versions[name]}` : range,
    ]),
  );

/**
 * Copies a template to `targetDir`, names the project and pins the Optimizely
 * packages to their latest published versions.
 */
export async function copyTemplate(
  templateName: TemplateName,
  targetDir: string,
  projectName: string,
): Promise<void> {
  const templateDir = getTemplateDir(templateName);

  if (!fs.existsSync(templateDir)) {
    throw new OptimizelyCreateAppError(
      `Template "${templateName}" not found at ${templateDir}`,
    );
  }

  copyDir(templateDir, targetDir);
  normalizeEnvFile(targetDir);

  const packageJsonPath = path.join(targetDir, 'package.json');
  if (fs.existsSync(packageJsonPath)) {
    const packageJson = JSON.parse(fs.readFileSync(packageJsonPath, 'utf-8'));
    const versions = await fetchLatestVersions();

    packageJson.name = projectName;
    packageJson.dependencies = withLatestVersions(packageJson.dependencies, versions);
    packageJson.devDependencies = withLatestVersions(
      packageJson.devDependencies,
      versions,
    );
    fs.writeFileSync(packageJsonPath, JSON.stringify(packageJson, null, 2) + '\n');
  }
}
