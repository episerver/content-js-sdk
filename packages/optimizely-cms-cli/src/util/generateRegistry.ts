import { join } from 'node:path';
import { generateGroup, generateName, isContract } from './generate.js';
import type { JsonContent, Manifest } from './manifest.js';

/** Options controlling how a registry file imports and initializes content */
export type RegistryOptions = {
  /** Resolve imports to `./<group>/<Name>` instead of `./<Name>` */
  useGrouping?: boolean;
  /** Import every name from this module instead of from one file per content */
  singleFileModule?: string;
  /** Include a `config({ apiKey })` call */
  includeConfig?: boolean;
};

const CONFIG_CALL = `  config({\n    apiKey: process.env.OPTIMIZELY_GRAPH_SINGLE_KEY!,\n  });`;

/** Placeholder used in the registry comment when no content type was pulled */
const EXAMPLE_CONTENT_TYPE_KEY = 'ArticlePage';

const generateRegistryImportPath = (content: JsonContent, useGrouping: boolean) =>
  useGrouping ?
    `./${generateGroup(content)}/${generateName(content)}`
  : `./${generateName(content)}`;

const generateRegistryImports = (
  contentTypes: JsonContent[],
  displayTemplates: JsonContent[],
  { useGrouping = false, singleFileModule, includeConfig = false }: RegistryOptions,
) => {
  const sdkImports = [
    includeConfig ? 'config' : undefined,
    contentTypes.length ? 'initContentTypeRegistry' : undefined,
    displayTemplates.length ? 'initDisplayTemplateRegistry' : undefined,
  ].filter(Boolean);

  const contents = [...contentTypes, ...displayTemplates];
  const contentImports =
    singleFileModule ?
      [`import { ${contents.map(generateName).join(', ')} } from '${singleFileModule}';`]
    : contents.map(
        content =>
          `import { ${generateName(content)} } from '${generateRegistryImportPath(content, useGrouping)}';`,
      );

  return [
    sdkImports.length ?
      `import { ${sdkImports.join(', ')} } from '@optimizely/cms-sdk';`
    : undefined,
    ...(contents.length ? contentImports : []),
  ]
    .filter(Boolean)
    .join('\n');
};

const generateRegistryCall = (initFunction: string, contents: JsonContent[]) =>
  `  ${initFunction}([\n${contents.map(it => `    ${generateName(it)},`).join('\n')}\n  ]);`;

const generateRegistryBody = (
  contentTypes: JsonContent[],
  displayTemplates: JsonContent[],
  { includeConfig = false }: RegistryOptions,
) =>
  [
    includeConfig ? CONFIG_CALL : undefined,
    contentTypes.length ?
      generateRegistryCall('initContentTypeRegistry', contentTypes)
    : undefined,
    displayTemplates.length ?
      generateRegistryCall('initDisplayTemplateRegistry', displayTemplates)
    : undefined,
  ]
    .filter(Boolean)
    .join('\n\n');

const generateRegistryComment = (contentTypes: JsonContent[]) => {
  const exampleKey =
    contentTypes.find(it => !isContract(it))?.key ?? EXAMPLE_CONTENT_TYPE_KEY;

  return `/**
 * Registers the generated content types and display templates with the SDK.
 *
 * Call this once from the application entry point, before rendering content.
 *
 * To render content with React, register the components that implement each
 * content type:
 *
 *   import { initReactComponentRegistry } from '@optimizely/cms-sdk/react/server';
 *
 *   initReactComponentRegistry({ resolver: { ${exampleKey}: ${exampleKey}Component } });
 */`;
};

/** Generates the file path for the registry file */
export const generateRegistryFilePath = (outputDir: string): string =>
  join(outputDir, 'registry.ts');

/**
 * Generates TypeScript code for a registry file: an `initialize()` function
 * registering every content type and display template with the SDK
 */
export const generateRegistryCode = (
  manifest: Manifest,
  options: RegistryOptions = {},
): string => {
  // Contracts belong in the registry: query generation resolves a contract
  // fragment by key, so an unregistered one throws GraphMissingContentTypeError
  // as soon as a content area holds a type that extends it.
  const contentTypes = manifest.contentTypes;
  const displayTemplates = manifest.displayTemplates ?? [];

  return `${generateRegistryImports(contentTypes, displayTemplates, options)}
${generateRegistryComment(contentTypes)}
export function initialize() {
${generateRegistryBody(contentTypes, displayTemplates, options)}
}
`;
};
