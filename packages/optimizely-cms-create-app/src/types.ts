import type { FRAMEWORKS, TEMPLATES } from './registry.js';

export type Framework = (typeof FRAMEWORKS)[number]['key'];

export type TemplateName = (typeof TEMPLATES)[number]['name'];

export type PackageManager = 'npm' | 'pnpm' | 'yarn';

export type Mode = 'create' | 'scaffold' | 'fresh';

export const CI_PROVIDERS = ['github', 'none'] as const;

export type CiProvider = (typeof CI_PROVIDERS)[number];

export type CreateOptions = {
  mode: 'create';
  projectName: string;
  template: TemplateName;
  packageManager: PackageManager;
  skipInstall: boolean;
  ci: CiProvider;
};

export type ScaffoldOptions = {
  mode: 'scaffold';
  framework: Framework;
  addSdk: boolean;
  addCli: boolean;
  packageManager: PackageManager;
  skipInstall: boolean;
};

export type FreshCreateOptions = {
  mode: 'fresh';
  projectName: string;
  framework: Framework;
  packageManager: PackageManager;
  skipInstall: boolean;
};

export type Options = CreateOptions | ScaffoldOptions | FreshCreateOptions;

export type ParsedArgs = {
  projectName?: string;
  template?: TemplateName;
  packageManager?: PackageManager;
  skipInstall: boolean;
  ci?: CiProvider;
  help: boolean;
  version: boolean;
};
