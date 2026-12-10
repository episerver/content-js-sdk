import { confirm } from '@inquirer/prompts';
import chalk from 'chalk';
import { BaseCommand } from '../../baseCommand.js';
import ora from 'ora';
import { createApiClient } from '../../service/cmsRestClient.js';
import { deleteContentTypes } from '../../service/contentTypeDeletion.js';
import { hasKey } from '../../util/general.js';

export default class DangerDeleteAllContentTypes extends BaseCommand<
  typeof DangerDeleteAllContentTypes
> {
  static override args = {};
  static override description =
    '⚠️  [DANGER] Delete ALL user-defined content types from the CMS (excludes system types)';
  static override examples = [
    '<%= config.bin %> <%= command.id %>',
    '<%= config.bin %> <%= command.id %> --host https://example.com',
  ];

  async run(): Promise<void> {
    const { flags } = await this.parse(DangerDeleteAllContentTypes);
    const spinner = ora('Fetching content types from CMS...').start();

    let client;
    try {
      client = await createApiClient(flags.host);
    } catch (error) {
      spinner.fail(chalk.red('Failed to connect to CMS'));
      throw error;
    }

    let contentTypes;
    try {
      const response = await client.GET('/contenttypes');
      contentTypes = response.data?.items;
      spinner.stop();
    } catch (error) {
      spinner.fail(chalk.red('Failed to fetch content types'));
      throw error;
    }

    if (!contentTypes) {
      console.error(chalk.red('Failed to fetch content types from the CMS'));
      process.exit(1);
    }

    const deletableTypes = contentTypes.filter(hasKey).filter(it => !it.source);

    if (deletableTypes.length === 0) {
      console.log(chalk.yellow('There are no user-defined content types in the CMS'));
      return;
    }

    const isConfirmed = await confirm({
      message: chalk.red.bold(
        `⚠️  This will delete ALL ${deletableTypes.length} user-defined content types. Are you sure?`,
      ),
      default: false,
    });

    if (!isConfirmed) {
      console.log(chalk.dim('Operation cancelled.'));
      return;
    }

    console.log();
    console.log(chalk.yellow.bold('💡 Tip: Delete project types only'));
    console.log(
      chalk.dim(
        'If you only want to delete types defined only in your project configuration,',
      ),
    );
    console.log(chalk.dim(`use: ${chalk.cyan('optimizely-cms-cli config delete')}`));

    // Show what will be deleted
    console.log(chalk.yellow.bold('\nContent types that will be deleted:'));
    for (const type of deletableTypes) {
      console.log(chalk.dim('  -'), chalk.yellow(`${type.displayName} (${type.key})`));
    }

    const isConfirmedAgain = await confirm({
      message: chalk.red.bold(
        '\n⚠️  This action cannot be undone. Proceed with deletion?',
      ),
      default: false,
    });

    if (!isConfirmedAgain) {
      console.log(chalk.dim('Operation cancelled.'));
      return;
    }

    console.log(); // Empty line before deletion starts
    await deleteContentTypes(
      client,
      deletableTypes.map(it => it.key),
    );
  }
}
