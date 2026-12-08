import { Args } from '@oclif/core';
import { confirm } from '@inquirer/prompts';
import ora from 'ora';
import chalk from 'chalk';
import { BaseCommand } from '../../baseCommand.js';
import { createApiClient } from '../../service/cmsRestClient.js';
import { HTTP_STATUS } from '../../util/general.js';

export default class ContentDelete extends BaseCommand<typeof ContentDelete> {
  static override args = {
    key: Args.string({
      description: 'Unique content type key to delete',
      required: true,
    }),
  };
  static override description = 'Delete a content type definition from the CMS';
  static override examples = [
    '<%= config.bin %> <%= command.id %> Article',
    '<%= config.bin %> <%= command.id %> ProductPage',
  ];

  async run(): Promise<void> {
    const { args, flags } = await this.parse(ContentDelete);

    // Confirm before deletion
    const isConfirmed = await confirm({
      message: `Are you sure you want to delete the content type "${chalk.yellow(args.key)}"? This action cannot be undone.`,
      default: false,
    });

    if (!isConfirmed) {
      console.log(chalk.dim('Deletion cancelled.'));
      return;
    }

    const spinner = ora(`Deleting content type "${args.key}"...`).start();

    try {
      const client = await createApiClient(flags.host);
      const { response, error } = await client.DELETE('/contenttypes/{key}', {
        params: {
          path: {
            key: args.key,
          },
        },
      });

      if (response.ok) {
        spinner.succeed(chalk.green(`Content type "${args.key}" deleted successfully`));
        return;
      }

      spinner.fail(chalk.red(`Failed to delete content type "${args.key}"`));

      if (!error) {
        console.error(chalk.red('An unexpected error occurred'));
      } else if (error.status === HTTP_STATUS.NOT_FOUND) {
        console.error(chalk.red(`Content type "${args.key}" not found`));
      } else if (error.status === HTTP_STATUS.CONFLICT) {
        console.error(chalk.red('Cannot delete: Content type is in use'));
      } else {
        console.error(
          chalk.red(`Error ${error.status}: ${error.title ?? 'Unknown error'}`),
        );
        if (error.detail) {
          console.error(chalk.dim(error.detail));
        }
      }

      process.exit(1);
    } catch (error) {
      spinner.fail(chalk.red('Failed to delete content type'));
      if (error instanceof Error) {
        console.error(chalk.red(error.message));
      }
      throw error;
    }
  }
}
