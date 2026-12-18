import { join } from 'node:path';
import type {
  ManifestContentType,
  ManifestDisplayTemplate,
  JsonContent,
  Manifest,
  SupportedFunctionType,
} from './manifest.js';
import {
  buildCircularDependencyMap,
  buildDependencyGraph,
  type CircularDependencyMap,
} from './dependency.js';
import { generateProperties, isImportable, markForImport } from './generateProperties.js';
import { OptimizelyCliError } from '../service/error.js';

type ContentCodeOptions = { useGrouping?: boolean; circularMap?: CircularDependencyMap };

const COMMON_KEY_CONTENTS = ['Contract', 'CT', 'ContentType', 'DT', 'DisplayTemplate'];

const MARKED_IMPORT_REGEX = /\<\|(.+?)\|\>/g;

// UTILITY FUNCTIONS

const unique = <T>(array: T[]): T[] => [...new Set(array)];

// TYPE GUARDS

const isContentType = (content: JsonContent): content is ManifestContentType =>
  'isContract' in content;

/** Whether the content is a contract */
export const isContract = (content: JsonContent): boolean =>
  isContentType(content) && content.isContract === true;

// NAME AND PATH GENERATION

const cleanKey = (key: string) => {
  const cleaned = key.replace(/[^a-zA-Z0-9_]/g, '');
  if (!cleaned || !/[a-zA-Z0-9]/.test(cleaned)) {
    throw new OptimizelyCliError(
      `Invalid key "${key}": must contain at least one alphanumeric character`,
    );
  }

  return cleaned;
};

const generateCommentContent = (content: JsonContent) =>
  (content.displayName || content.key).replace(/\*\//g, '*\\/');

const generateFunctionType = (content: JsonContent): SupportedFunctionType => {
  if (isContentType(content)) return content.isContract ? 'contract' : 'contentType';
  return 'displayTemplate';
};

/** The folder a content type or display template is generated into when grouping */
export const generateGroup = (content: JsonContent): string => {
  if (!isContentType(content)) return 'displayTemplates';
  if (isContract(content)) return 'contract';
  return content.baseType?.replace(/^_/, '') ?? '';
};

/** The exported name of a generated content type or display template */
export const generateName = (content: JsonContent): string => {
  const cleaned = cleanKey(content.key);
  if (COMMON_KEY_CONTENTS.some(it => cleaned.endsWith(it))) return cleaned;

  const nameSuffix =
    isContentType(content) && content.isContract ? 'Contract'
    : isContentType(content) ? 'CT'
    : 'DT';

  return cleaned + nameSuffix;
};

const generateImportPath = (
  content: JsonContent,
  fromGroup?: string,
  toGroup?: string,
): string => {
  if (fromGroup !== toGroup) return `../${toGroup}/${generateName(content)}`;
  return `./${generateName(content)}`;
};

// ARGUMENT GENERATION

const stringify = (value: unknown) => JSON.stringify(value, null, 2);

const markTypeReferences = (
  keys: string[] | undefined,
  { key, circularMap }: { key: string; circularMap?: CircularDependencyMap },
) =>
  keys?.length ?
    keys.map(it => (isImportable(it) ? markForImport(it, key, circularMap) : it))
  : undefined;

const generateContentTypeArguments = (
  content: ManifestContentType,
  circularMap?: CircularDependencyMap,
) =>
  stringify({
    key: content.key,
    displayName: content.displayName,
    icon: content.icon === '' ? undefined : content.icon,
    baseType: content.baseType ?? 'null',
    compositionBehaviors:
      content.compositionBehaviors?.length ? content.compositionBehaviors : undefined,
    mayContainTypes: markTypeReferences(content.mayContainTypes, {
      key: content.key,
      circularMap,
    }),
    extends: markTypeReferences(content.contracts, { key: content.key, circularMap }),
    properties: generateProperties(content, circularMap),
  });

const generateContractArguments = (
  content: ManifestContentType,
  circularMap?: CircularDependencyMap,
) =>
  stringify({
    key: content.key,
    displayName: content.displayName,
    properties: generateProperties(content, circularMap),
  });

const generateDisplayTemplateArguments = (content: ManifestDisplayTemplate) =>
  stringify({
    key: content.key,
    isDefault: content.isDefault,
    displayName: content.displayName,
    contentType: 'contentType' in content ? content.contentType : undefined,
    nodeType: 'nodeType' in content ? content.nodeType : undefined,
    baseType: 'baseType' in content ? content.baseType : undefined,
    settings: content.settings,
  });

/** Generates JSON-stringified arguments for contentType(), contract(), or displayTemplate() functions */
export const generateArguments = (
  content: JsonContent,
  circularMap?: CircularDependencyMap,
): string => {
  if (isContract(content)) return generateContractArguments(content, circularMap);
  if (isContentType(content)) return generateContentTypeArguments(content, circularMap);
  return generateDisplayTemplateArguments(content);
};

// IMPORT HANDLING

const findContent = (key: string, manifest: Manifest) =>
  manifest.contentTypes.find(it => it.key === key) ??
  manifest.displayTemplates?.find(it => it.key === key) ??
  null;

const extractMarkedImports = (content: string): string[] => {
  const matches = content.matchAll(MARKED_IMPORT_REGEX);
  return unique(Array.from(matches, match => match[1]));
};

/** Extracts content types marked for import and resolves them from the manifest */
export const findImportedComponents = (
  manifest: Manifest,
  contents: string,
): JsonContent[] =>
  extractMarkedImports(contents)
    .map(key => findContent(key, manifest))
    .filter((content): content is JsonContent => content !== null);

const generateComponentImport = (content: JsonContent, fromGroup?: string) => {
  const toGroup = fromGroup ? generateGroup(content) : undefined;
  return `import { ${generateName(content)} } from '${generateImportPath(content, fromGroup, toGroup)}';`;
};

const removeImportMarkers = (
  item: string,
  components: JsonContent[],
  currentKey: string,
): string =>
  components
    .reduce(
      (acc, component) =>
        acc.replaceAll(
          `"<|${component.key}|>"`,
          component.key === currentKey ? "'_self'" : generateName(component),
        ),
      item,
    )
    .replaceAll('<|', '')
    .replaceAll('|>', '');

/** The arguments for a content's define call, with imported types resolved, and the types it imports */
function generateResolvedArguments(
  content: JsonContent,
  manifest: Manifest,
  circularMap?: CircularDependencyMap,
): { argumentsString: string; importedComponents: JsonContent[] } {
  const argumentsWithImports = generateArguments(content, circularMap);
  const importedComponents = findImportedComponents(manifest, argumentsWithImports);
  const argumentsString = removeImportMarkers(
    argumentsWithImports,
    importedComponents,
    content.key,
  );

  return { argumentsString, importedComponents };
}

// CODE GENERATION

const sortByDependencies = (
  contents: JsonContent[],
  manifest: Manifest,
): JsonContent[] => {
  const dependencyMap = buildDependencyGraph(contents, manifest);

  const sorted: JsonContent[] = [];
  const visited = new Set<string>();
  const visiting = new Set<string>();

  const visit = (key: string): void => {
    if (visited.has(key) || visiting.has(key)) return;

    visiting.add(key);
    for (const dependencyKey of dependencyMap.get(key) ?? []) visit(dependencyKey);
    visiting.delete(key);
    visited.add(key);

    const content = contents.find(it => it.key === key);
    if (content) sorted.push(content);
  };

  for (const content of contents) visit(content.key);
  return sorted;
};

const findUsedContentTypes = (contents: JsonContent[]): SupportedFunctionType[] =>
  unique(contents.map(generateFunctionType));

const cleanupString = (item: string) =>
  item
    // Remove quotes from object keys: "key": → key:
    .replaceAll(/"(\w+)":/g, '$1:')
    // Convert JSON string literals from double-quoted to single-quoted.
    // For each matched string value: unescape \" → " (safe inside single quotes)
    // and escape any literal ' → \' to avoid breaking the single-quoted string.
    .replaceAll(
      /"((?:[^"\\]|\\.)*)"/g,
      (_, inner: string) => `'${inner.replaceAll('\\"', '"').replaceAll("'", "\\'")}'`,
    );

const generateDefinition = (content: JsonContent, argumentsString: string) => `/**
 * ${generateCommentContent(content)}
 */
export const ${generateName(content)} = ${generateFunctionType(content)}(${argumentsString});
`;

/** Generates TypeScript code for a content type or display template */
export const generateContentCode = (
  content: JsonContent,
  manifest: Manifest,
  { useGrouping = false, circularMap }: ContentCodeOptions = {},
): string => {
  const group = useGrouping ? generateGroup(content) : undefined;
  const { argumentsString, importedComponents } = generateResolvedArguments(
    content,
    manifest,
    circularMap,
  );
  const componentImports = importedComponents
    .filter(it => it.key !== content.key)
    .map(it => generateComponentImport(it, group))
    .join('\n');

  const code = `import { ${generateFunctionType(content)} } from '@optimizely/cms-sdk';
${componentImports ? `${componentImports}\n` : ''}
${generateDefinition(content, argumentsString)}`;

  return cleanupString(code);
};

/** Generates TypeScript code for a full manifest */
export const generateManifestCode = (manifest: Manifest): string => {
  const contents = sortByDependencies(
    [...manifest.contentTypes, ...(manifest.displayTemplates ?? [])],
    manifest,
  );
  const circularMap = buildCircularDependencyMap(contents, manifest);
  const definitions = contents.map(content =>
    generateDefinition(
      content,
      generateResolvedArguments(content, manifest, circularMap).argumentsString,
    ),
  );

  const code = `import { ${findUsedContentTypes(contents).join(', ')} } from '@optimizely/cms-sdk';

  ${definitions.join('\n')}
`;

  return cleanupString(code);
};

/** Generates the file path for a content type or display template */
export const generateFilePath = (
  content: JsonContent,
  outputDir: string,
  useGrouping: boolean = false,
): string =>
  useGrouping ?
    join(outputDir, generateGroup(content), `${generateName(content)}.ts`)
  : join(outputDir, `${generateName(content)}.ts`);

/** Generates the file path for a manifest file */
export const generateManifestFilePath = (outputDir: string): string =>
  join(outputDir, 'manifest.ts');

/** Returns unique group names from content array */
export const generateGroups = (contents: JsonContent[]): string[] =>
  unique(contents.map(generateGroup));
