import { OptimizelyCreateAppError } from './error.js';
import type { PackageManager } from './types.js';

/** The command that installs a project's dependencies. */
export const getInstallCommand = (packageManager: PackageManager): string =>
  packageManager === 'yarn' ? 'yarn' : `${packageManager} install`;

/** The command that adds `dependencies` to a project, as dev dependencies when `isDev`. */
export function getAddCommand(
  packageManager: PackageManager,
  dependencies: string[],
  isDev: boolean,
): string {
  switch (packageManager) {
    case 'npm':
      return `npm install ${isDev ? '--save-dev' : ''} ${dependencies.join(' ')}`.trim();
    case 'pnpm':
      return `pnpm add ${isDev ? '-D' : ''} ${dependencies.join(' ')}`.trim();
    case 'yarn':
      return `yarn add ${isDev ? '-D' : ''} ${dependencies.join(' ')}`.trim();
    default: {
      const unhandled: never = packageManager;
      throw new OptimizelyCreateAppError(`Unknown package manager: ${unhandled}`);
    }
  }
}

/** The command that runs a package.json script. */
export const getRunCommand = (packageManager: PackageManager, script: string): string =>
  packageManager === 'npm' ? `npm run ${script}` : `${packageManager} ${script}`;
