import { Args, Command, Flags } from '@oclif/core';
import * as path from 'node:path';
import chalk from 'chalk';
import { access } from 'node:fs/promises';
import { constants } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { findMetaData, readFromPath } from '../../service/utils.js';
import { extractAnnotations } from '../../mapper/contentToAnnotations.js';
import {
  checkWrite,
  patchAnnotation,
  type AdsConnection,
  type AnnotationWrite,
  type AnnotationWriteResult,
} from '../../service/ads/annotationClient.js';
import { readAdsConnection } from '../../service/config.js';
import { adsErrors } from '../../service/error.js';

const { AnnotationError } = adsErrors;

// These errors would repeat for every annotation, so the run stops at the first one
const STOPS_THE_RUN = ['auth', 'source-not-found', 'unavailable'];

/** Writes one annotation; a contended write is retried once, as Opal advises */
const write = async (
  connection: AdsConnection,
  request: AnnotationWrite,
): Promise<AnnotationWriteResult> => {
  try {
    return await patchAnnotation(connection, request);
  } catch (error) {
    if (error instanceof AnnotationError && error.kind === 'contended') {
      return patchAnnotation(connection, request);
    }
    throw error;
  }
};

export default class AnnotationsPush extends Command {
  static override args = {
    file: Args.string({
      description: 'configuration file',
      default: './optimizely.config.mjs',
    }),
  };
  static override flags = {
    dryRun: Flags.boolean({
      description: 'print what would be sent, and send nothing',
    }),
    takeOwnership: Flags.boolean({
      description:
        'overwrite annotations owned by another origin, for example labels edited in the ADS UI',
    }),
  };
  static override description =
    'Push the instructions and labels declared in content type definitions to Opal (ADS). Does not touch the CMS';
  static override examples = [
    '<%= config.bin %> <%= command.id %>',
    '<%= config.bin %> <%= command.id %> --dryRun',
    '<%= config.bin %> <%= command.id %> --takeOwnership',
  ];

  async run(): Promise<void> {
    const { args, flags } = await this.parse(AnnotationsPush);
    const configFilePath = path.resolve(process.cwd(), args.file);

    try {
      await access(configFilePath, constants.R_OK);
    } catch {
      console.error(chalk.red(`Configuration file not found: ${configFilePath}`));
      process.exit(1);
    }

    const { componentPaths } = await readFromPath(pathToFileURL(configFilePath).href);

    if (!componentPaths || !Array.isArray(componentPaths)) {
      console.error(
        chalk.red('Invalid configuration: "components" field must be an array'),
      );
      process.exit(1);
    }

    const { contentTypes } = await findMetaData(
      componentPaths,
      pathToFileURL(path.dirname(configFilePath)).href,
      { log: false },
    );
    const declarations = extractAnnotations(contentTypes);

    if (declarations.length === 0) {
      console.log('No annotations declared. Nothing to push.');
      return;
    }

    if (flags.dryRun) {
      let refused = 0;
      for (const { target, patch } of declarations) {
        try {
          checkWrite(target, patch);
        } catch (error) {
          if (!(error instanceof AnnotationError)) throw error;
          refused++;
          console.error(chalk.red(`✖ ${target}`));
          console.error(error.message.replace(/^/gm, '  '));
          continue;
        }
        console.log(`${target}\n${JSON.stringify(patch, null, 2)}`);
      }
      console.log(
        chalk.dim(
          `Dry run: ${declarations.length - refused} annotation(s) would be sent, ${refused} refused. Nothing was sent.`,
        ),
      );
      if (refused > 0) process.exit(1);
      return;
    }

    const connection = readAdsConnection();
    const counts = { created: 0, updated: 0, failed: 0 };

    for (const { target, patch } of declarations) {
      try {
        const { outcome } = await write(connection, {
          target,
          patch,
          takeOwnership: flags.takeOwnership,
        });
        counts[outcome]++;
        console.log(`${chalk.green('✔')} ${outcome} ${target}`);
      } catch (error) {
        if (!(error instanceof AnnotationError)) throw error;

        counts.failed++;
        console.error(chalk.red(`✖ ${target}`));
        console.error(error.message.replace(/^/gm, '  '));
        if (error.kind === 'owned-by-other-origin') {
          console.error(chalk.dim('  Run again with --takeOwnership to overwrite it.'));
        }
        if (STOPS_THE_RUN.includes(error.kind)) {
          console.error(chalk.dim('Stopping: this would fail for every annotation.'));
          break;
        }
      }
    }

    const notSent = declarations.length - counts.created - counts.updated - counts.failed;
    console.log(
      `Created ${counts.created}, updated ${counts.updated}, failed ${counts.failed}` +
        (notSent ? `, not sent ${notSent}` : ''),
    );
    if (counts.failed > 0) process.exit(1);
  }
}
