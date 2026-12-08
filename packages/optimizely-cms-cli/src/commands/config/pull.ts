import { Flags } from '@oclif/core';
import { resolve, dirname, basename } from 'node:path';
import ora, { type Ora } from 'ora';
import chalk from 'chalk';
import { confirm, input, select } from '@inquirer/prompts';
import { BaseCommand } from '../../baseCommand.js';
import { createApiClient } from '../../service/cmsRestClient.js';
import { OptimizelyCliError } from '../../service/error.js';
import {
  writeContentFiles,
  writeRegistry,
  writeSingleFile,
} from '../../service/manifestFiles.js';
import { formatCounts, validateManifest } from '../../util/general.js';
import { filterOutBuiltinTypes } from '../../util/mapping.js';

type OutputType = 'single-file' | 'individual' | 'group';
type ApiProblem = {
  status?: number | null;
  title?: string | null;
  message?: string;
  detail?: string | null;
};

const defaultOutput = './src/content-types';
const outputFlags = ['output', 'single-file', 'individual', 'group'] as const;

export default class ConfigPull extends BaseCommand<typeof ConfigPull> {
  static override flags = {
    includeReadOnly: Flags.boolean({
      char: 'r',
      aliases: ['include-read-only'],
      description:
        'Include read-only content types in the manifest. This may include system-generated content types that are not editable in the CMS.',
      default: false,
    }),
    output: Flags.string({
      char: 'o',
      description: 'Output directory for generated files',
      exclusive: ['json'],
    }),
    json: Flags.boolean({
      char: 'j',
      description: 'Output manifest as JSON to stdout (useful for piping)',
      exclusive: [...outputFlags],
      default: false,
    }),
    'single-file': Flags.boolean({
      char: 's',
      description: 'Produce single file containing all types',
      exclusive: ['individual', 'group', 'json'],
      default: false,
    }),
    individual: Flags.boolean({
      char: 'i',
      description: 'Write each type to a separate file',
      exclusive: ['single-file', 'group', 'json'],
      default: false,
    }),
    group: Flags.boolean({
      char: 'g',
      description:
        'Group files by base type (page/, component/, section/, etc.) and co-locate display templates with their content types',
      exclusive: ['individual', 'single-file', 'json'],
      default: false,
    }),
  };
  static override description =
    'Pull content types from CMS. Generates TypeScript files, prompting in a terminal for anything the flags leave open. Outputs JSON with --json, or outside a terminal when no output flag is given';
  static override examples = [
    '<%= config.bin %> <%= command.id %>',
    '<%= config.bin %> <%= command.id %> --output ./src/types',
    '<%= config.bin %> <%= command.id %> --group',
    '<%= config.bin %> <%= command.id %> --output ./src/types --group',
    '<%= config.bin %> <%= command.id %> --include-read-only',
    '<%= config.bin %> <%= command.id %> --json > manifest.json',
    '<%= config.bin %> <%= command.id %> --json | jq .contentTypes',
  ];

  // API METHODS

  /**
   * Fetches the manifest from CMS
   * @throws Error with descriptive message if fetch fails
   */
  private async fetchManifest(host?: string, includeReadOnly?: boolean) {
    const restClient = await createApiClient(host);
    const { data, error, response } = await restClient.GET('/manifest', {
      params: {
        query: {
          sections: ['contentTypes', 'displayTemplates', 'propertyGroups'],
          ...(includeReadOnly ? { includeReadOnly } : {}),
        },
      },
    });
    if (error || !response.ok) {
      throw new OptimizelyCliError(this.buildErrorMessage(error, response));
    }
    return data;
  }

  // ERROR HANDLING

  /**
   * Builds formatted error message from API response
   */
  private buildErrorMessage(error: ApiProblem | undefined, response: Response): string {
    const status = error?.status ?? response.status;
    const title = error?.title ?? error?.message ?? response.statusText;
    const detail = error?.detail;

    let message = 'Failed to fetch manifest from CMS';
    if (status) message += chalk.dim(` (status ${status})`);
    if (title) message += `: ${chalk.yellow(title)}`;
    if (detail) message += chalk.dim(` - ${detail}`);

    return message;
  }

  /**
   * Validates response is not empty and handles error if it is
   * @returns true if response is valid, false otherwise
   */
  private handleEmptyResponse(response: unknown, spinner: Ora): boolean {
    if (!response) {
      spinner.fail('The server did not respond with any content');
      process.exitCode = 1;
      return false;
    }
    return true;
  }

  private warnAboutReadOnly(includeReadOnly: boolean) {
    if (includeReadOnly) {
      this.log(
        chalk.yellow(
          'Pulling all content types including read-only ones. This may include system-generated content types that are not editable in the CMS.',
        ),
      );
    }
  }

  // PROMPTS

  // A .ts(x) output path forces a single file, whatever the flags say
  private async resolveOutputType(
    flags: { 'single-file': boolean; individual: boolean; group: boolean },
    { isFilePath, isInteractive }: { isFilePath: boolean; isInteractive: boolean },
  ): Promise<OutputType> {
    if (isFilePath || flags['single-file']) return 'single-file';
    if (flags.individual) return 'individual';
    if (flags.group || !isInteractive) return 'group';

    return select<OutputType>({
      message: 'How would you like to organize the output?',
      choices: [
        {
          name: 'Group by base type (page/, component/, section/, etc.)',
          value: 'group',
        },
        { name: 'Individual files', value: 'individual' },
        { name: 'Single file', value: 'single-file' },
      ],
      default: 'group',
    });
  }

  // OUTPUT HANDLERS

  /**
   * Handles JSON output mode - fetches and outputs manifest as JSON to stdout
   */
  private async handleJsonOutput(
    host: string | undefined,
    includeReadOnly: boolean,
  ): Promise<void> {
    const spinner = ora({
      stream: process.stderr,
      text: 'Downloading configuration from CMS',
    }).start();

    try {
      const response = await this.fetchManifest(host, includeReadOnly);
      if (!this.handleEmptyResponse(response, spinner)) return;

      spinner.succeed(` Downloaded configuration from CMS (${formatCounts(response)})`);

      try {
        this.log(JSON.stringify(response, null, 2));
      } catch {
        spinner.fail('Failed to serialize response to JSON');
        process.exitCode = 1;
        throw new OptimizelyCliError(
          'Response contains unserializable data (circular references or BigInt values)',
        );
      }
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      spinner.fail(errorMessage);
      process.exitCode = 1;
      throw error;
    }
  }

  // MAIN EXECUTION

  async run(): Promise<void> {
    const { flags } = await this.parse(ConfigPull);
    const isInteractive = process.stdout.isTTY === true && process.stdin.isTTY === true;
    const hasOutputFlag = outputFlags.some(flag => Boolean(flags[flag]));
    const shouldOutputJson = flags.json || (!isInteractive && !hasOutputFlag);
    const shouldIncludeReadOnly = flags.includeReadOnly;

    if (shouldOutputJson) return this.handleJsonOutput(flags.host, shouldIncludeReadOnly);

    // Warn only after json output, to avoid crowding stdout
    this.warnAboutReadOnly(shouldIncludeReadOnly);

    // Prompt for output directory if not provided
    const providedOutput =
      flags.output ??
      (isInteractive ?
        await input({
          message: 'Where should the generated file(s) be saved?',
          default: defaultOutput,
        })
      : defaultOutput);
    const resolvedOutput = resolve(process.cwd(), providedOutput);

    // Check if user provided a file path (ends with .ts or .tsx)
    const isForcedSingleFileMode = /\.tsx?$/.test(providedOutput);
    const outputType = await this.resolveOutputType(flags, {
      isFilePath: isForcedSingleFileMode,
      isInteractive,
    });

    const shouldWriteRegistry =
      isInteractive &&
      (await confirm({
        message: 'Generate a registry file (registry.ts) for the generated types?',
        default: false,
      }));

    const shouldIncludeConfig =
      shouldWriteRegistry &&
      (await confirm({
        message: 'Include a config({ apiKey }) call in the registry file?',
        default: false,
      }));

    // Warn if conflicting flags are present
    if (isForcedSingleFileMode && (flags.group || flags.individual)) {
      this.warn(
        'Flags --group and --individual are ignored when --output ends with .ts(x) (single-file mode)',
      );
    }

    const spinner = ora('Downloading configuration from CMS').start();

    try {
      const response = await this.fetchManifest(flags.host, shouldIncludeReadOnly);
      if (!this.handleEmptyResponse(response, spinner)) return;

      spinner.text = 'Validating manifest';

      if (!validateManifest(response)) {
        spinner.fail('Invalid manifest: contentTypes array not found');
        process.exitCode = 1;
        return;
      }

      const manifest = {
        ...response,
        contentTypes: filterOutBuiltinTypes(response.contentTypes),
      };

      spinner.succeed(' Downloaded configuration from CMS');

      if (outputType === 'single-file') {
        await writeSingleFile(manifest, {
          output: resolvedOutput,
          displayOutput: providedOutput,
          isFilePath: isForcedSingleFileMode,
        });
      } else {
        await writeContentFiles(manifest, {
          outputDir: resolvedOutput,
          displayOutput: providedOutput,
          useGrouping: outputType === 'group',
        });
      }

      if (!shouldWriteRegistry) return;

      const isSingleFile = outputType === 'single-file';
      await writeRegistry(
        isSingleFile && isForcedSingleFileMode ? dirname(resolvedOutput) : resolvedOutput,
        manifest,
        {
          useGrouping: outputType === 'group',
          singleFileModule:
            isSingleFile ?
              `./${basename(isForcedSingleFileMode ? resolvedOutput : 'manifest.ts').replace(/\.tsx?$/, '')}`
            : undefined,
          includeConfig: shouldIncludeConfig,
        },
      );
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      spinner.fail(errorMessage);
      process.exitCode = 1;
      throw error;
    }
  }
}
