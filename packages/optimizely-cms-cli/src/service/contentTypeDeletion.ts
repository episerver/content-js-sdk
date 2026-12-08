import chalk from 'chalk';
import type { Client } from 'openapi-fetch';
import ora from 'ora';
import { HTTP_STATUS } from '../util/general.js';
import type { paths } from './apiSchema/openapi-schema-types.js';

// Returns whether the content type was deleted
async function deleteContentType(client: Client<paths>, key: string): Promise<boolean> {
  const spinner = ora(`Deleting ${key}...`).start();
  const { response, error } = await client.DELETE('/contenttypes/{key}', {
    params: { path: { key } },
  });

  if (response.ok) {
    spinner.succeed(chalk.green(`'${key}' deleted`));
    return true;
  }

  spinner.fail(chalk.red(`'${key}' cannot be deleted`));
  if (!error) return false;

  console.error(chalk.dim(`  Error: ${error.title ?? 'Unknown error'}`));
  if (response.status === HTTP_STATUS.CONFLICT && error.code === 'DependencyConflict') {
    console.error(
      chalk.dim(
        '  This type cannot be deleted because content instances of this type exist.',
      ),
    );
    console.error(chalk.dim('  Delete the content items first, then retry.'));
  } else if (error.detail) {
    console.error(chalk.dim(`  Details: ${error.detail}`));
  }
  return false;
}

/** Deletes content types one at a time, then prints how many were deleted and how many failed. */
export async function deleteContentTypes(
  client: Client<paths>,
  keys: string[],
): Promise<void> {
  const outcomes: boolean[] = [];

  // One at a time, so the spinners do not overlap
  for (const key of keys) outcomes.push(await deleteContentType(client, key));

  const successCount = outcomes.filter(Boolean).length;
  const failureCount = outcomes.length - successCount;

  console.log();
  console.log(chalk.cyan.bold('Summary:'));
  console.log(chalk.green(`  ✓ Successfully deleted: ${successCount}`));
  if (failureCount > 0) {
    console.log(chalk.red(`  ✗ Failed to delete: ${failureCount}`));
  }
}
