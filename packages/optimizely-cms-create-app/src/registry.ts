export type FrameworkConfig = {
  key: string;
  label: string;
  detectPackage: string;
  createCommand: string;
};

export type TemplateConfig = {
  name: string;
  label: string;
  hint: string;
  framework: string;
  source: string;
};

export const FRAMEWORKS: FrameworkConfig[] = [
  {
    key: 'nextjs',
    label: 'Next.js',
    detectPackage: 'next',
    createCommand: 'npx create-next-app@latest',
  },
  {
    key: 'tanstack',
    label: 'TanStack Start',
    detectPackage: '@tanstack/react-start',
    createCommand: 'npx @tanstack/create-start@latest',
  },
];

export const TEMPLATES: TemplateConfig[] = [
  {
    name: 'nextjs-starter',
    label: 'Next.js Starter',
    hint: 'Minimal Next.js + Optimizely CMS',
    framework: 'nextjs',
    source: 'samples/nextjs-template',
  },
  {
    name: 'nextjs-stride',
    label: 'Next.js Stride',
    hint: 'Full demo site with Tailwind',
    framework: 'nextjs',
    source: 'templates/stride',
  },
  {
    name: 'nextjs-alloy',
    label: 'Next.js Alloy',
    hint: 'Full demo site with Tailwind',
    framework: 'nextjs',
    source: 'templates/alloy',
  },
  {
    name: 'tanstack-starter',
    label: 'TanStack Start',
    hint: 'TanStack Start + Optimizely CMS',
    framework: 'tanstack',
    source: 'samples/tanstack-template',
  },
];

export const PACKAGES = {
  sdk: { name: '@optimizely/cms-sdk', pkgDir: 'packages/optimizely-cms-sdk' },
  cli: { name: '@optimizely/cms-cli', pkgDir: 'packages/optimizely-cms-cli' },
  codegen: { name: '@optimizely/cms-codegen', pkgDir: 'packages/optimizely-cms-codegen' },
} as const;

export const TEMPLATE_NAMES = TEMPLATES.map(it => it.name);

/** The display name of a framework key, or the key itself when unknown. */
export const getFrameworkLabel = (key: string): string =>
  FRAMEWORKS.find(it => it.key === key)?.label ?? key;
