import fs from 'node:fs';
import path from 'node:path';
import * as p from '@clack/prompts';
import type { ScaffoldOptions } from './types.js';
import { getAddCommand } from './packageManager.js';
import { getScaffoldDir } from './template.js';
import { exec } from './util/general.js';
import { ensureGitIgnored } from './gitignore.js';
import { PACKAGES } from './registry.js';

/**
 * Adds the SDK and CLI to the project in the current directory, with the
 * config, `.env` and client files it is missing.
 */
export async function augmentProject(options: ScaffoldOptions): Promise<void> {
  const cwd = process.cwd();
  const spinner = p.spinner();

  const dependencies: string[] = [];
  const devDependencies: string[] = [];

  if (options.addSdk) dependencies.push(PACKAGES.sdk.name);
  if (options.addCli) devDependencies.push(PACKAGES.cli.name);

  let isCliInstalled = false;

  if (!options.skipInstall && (dependencies.length > 0 || devDependencies.length > 0)) {
    spinner.start('Installing packages...');
    try {
      if (dependencies.length > 0) {
        exec(getAddCommand(options.packageManager, dependencies, false), cwd);
      }
      if (devDependencies.length > 0) {
        exec(getAddCommand(options.packageManager, devDependencies, true), cwd);
        isCliInstalled = true;
      }
      spinner.stop('Packages installed.');
    } catch {
      spinner.stop('Failed to install packages. Run install manually.');
    }
  }

  const scaffoldDir = path.join(getScaffoldDir(), options.framework);

  copyIfNotExists(
    path.join(scaffoldDir, 'optimizely.config.mjs'),
    path.join(cwd, 'optimizely.config.mjs'),
  );

  copyIfNotExists(path.join(scaffoldDir, 'env.template'), path.join(cwd, '.env'));

  if (ensureGitIgnored(cwd, '.env')) p.log.info('Added .env to .gitignore.');

  const libDir =
    fs.existsSync(path.join(cwd, 'src')) ?
      path.join(cwd, 'src', 'lib')
    : path.join(cwd, 'lib');

  fs.mkdirSync(libDir, { recursive: true });
  copyIfNotExists(
    path.join(scaffoldDir, 'optimizely.ts'),
    path.join(libDir, 'optimizely.ts'),
  );

  if (options.framework === 'nextjs') {
    const appDir =
      fs.existsSync(path.join(cwd, 'src', 'app')) ?
        path.join(cwd, 'src', 'app')
      : path.join(cwd, 'app');

    const catchAllDir = path.join(appDir, '[...slug]');
    const catchAllPage = path.join(catchAllDir, 'page.tsx');
    if (!fs.existsSync(catchAllPage)) {
      fs.mkdirSync(catchAllDir, { recursive: true });
      copyIfNotExists(path.join(scaffoldDir, 'catch-all-page.tsx'), catchAllPage);
    }
  }

  if (isCliInstalled) {
    addScriptToPackageJson(cwd, 'opti-push', 'optimizely-cms-cli manifest push');
  }

  p.note(
    [
      '# Configure your CMS credentials in .env',
      '# Add to your root layout.tsx:',
      "import '@/lib/optimizely';",
      '# Then start developing',
    ].join('\n'),
    'Next steps',
  );

  p.outro('Optimizely CMS SDK added to your project!');
}

function copyIfNotExists(src: string, dest: string): void {
  if (fs.existsSync(dest)) return;
  if (!fs.existsSync(src)) return;
  fs.copyFileSync(src, dest);
}

function addScriptToPackageJson(
  dir: string,
  scriptName: string,
  scriptCommand: string,
): void {
  const packageJsonPath = path.join(dir, 'package.json');
  if (!fs.existsSync(packageJsonPath)) return;

  const packageJson = JSON.parse(fs.readFileSync(packageJsonPath, 'utf-8'));
  packageJson.scripts ??= {};
  if (packageJson.scripts[scriptName]) return;

  packageJson.scripts[scriptName] = scriptCommand;
  fs.writeFileSync(packageJsonPath, JSON.stringify(packageJson, null, 2) + '\n');
}
