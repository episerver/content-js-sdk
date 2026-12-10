import chalk from 'chalk';
import ora, { type Ora } from 'ora';
import { mkdir } from 'node:fs/promises';
import { basename, dirname } from 'node:path';
import { buildCircularDependencyMap } from '../util/dependency.js';
import {
  generateContentCode,
  generateFilePath,
  generateGroups,
  generateManifestCode,
  generateManifestFilePath,
} from '../util/generate.js';
import {
  generateRegistryCode,
  generateRegistryFilePath,
} from '../util/generateRegistry.js';
import { pluralize } from '../util/general.js';
import { getRelevantPath, makeDirs, makeFile, makeFiles } from '../util/make.js';
import type { Manifest } from '../util/manifest.js';

type GeneratedFile = { path: string; content: string };

function logManifestStats(manifest: Manifest, spinner: Ora) {
  console.log();
  spinner.info(`Content types: ${manifest.contentTypes.length}`);
  spinner.info(`Display templates: ${manifest.displayTemplates?.length ?? 0}`);
  console.log();
}

function logGeneratedFiles(files: GeneratedFile[], outputDir: string) {
  const displayPaths = files.map(file => getRelevantPath(file.path, outputDir)).sort();

  console.log();
  console.log(chalk.cyan.bold('\nGenerated files:'));
  for (const path of displayPaths) console.log(chalk.dim('  -'), chalk.green(path));
  console.log();
}

/**
 * Writes the whole manifest to one file: `output` itself when it names a file,
 * otherwise manifest.ts inside it. `displayOutput` is the path as the user gave it.
 */
export async function writeSingleFile(
  manifest: Manifest,
  {
    output,
    displayOutput,
    isFilePath,
  }: { output: string; displayOutput: string; isFilePath: boolean },
): Promise<void> {
  const spinner = ora('Generating file').start();
  const outputDir = isFilePath ? dirname(output) : output;
  const filePath = isFilePath ? output : generateManifestFilePath(output);

  await mkdir(outputDir, { recursive: true });
  await makeFile({ path: filePath, content: generateManifestCode(manifest) });

  logManifestStats(manifest, spinner);
  const fileName = isFilePath ? basename(output) : 'manifest.ts';
  const displayLocation = isFilePath ? dirname(displayOutput) : displayOutput;
  spinner.succeed(` Generated ${fileName} file in ${displayLocation}`);
}

/** Writes one file per content type and display template, in base type folders when `useGrouping`. */
export async function writeContentFiles(
  manifest: Manifest,
  {
    outputDir,
    displayOutput,
    useGrouping,
  }: { outputDir: string; displayOutput: string; useGrouping: boolean },
): Promise<void> {
  const allContents = [...manifest.contentTypes, ...(manifest.displayTemplates ?? [])];
  const spinner = ora(
    `Generating ${allContents.length} ${pluralize(allContents.length, 'file')}`,
  ).start();

  await mkdir(outputDir, { recursive: true });

  const circularMap = buildCircularDependencyMap(allContents, manifest);
  const files = allContents.map(content => ({
    path: generateFilePath(content, outputDir, useGrouping),
    content: generateContentCode(content, manifest, { useGrouping, circularMap }),
  }));

  if (useGrouping) await makeDirs(generateGroups(allContents), outputDir);
  await makeFiles(files);

  logGeneratedFiles(files, outputDir);
  logManifestStats(manifest, spinner);
  spinner.succeed(` Generated ${files.length} file(s) in ${displayOutput}`);
}

/**
 * Writes registry.ts next to the generated content types (at the root of the
 * output directory when files are grouped into subfolders)
 */
export async function writeRegistry(
  outputDir: string,
  manifest: Manifest,
  options: { useGrouping: boolean; singleFileModule?: string; includeConfig: boolean },
): Promise<void> {
  await makeFile({
    path: generateRegistryFilePath(outputDir),
    content: generateRegistryCode(manifest, options),
  });

  ora().succeed(` Generated registry.ts in ${outputDir}`);
}
