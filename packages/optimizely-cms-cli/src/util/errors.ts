import chalk from 'chalk';

type PackageImportError = { section?: string | null; message?: string | null };

type ImportResult = {
  readonly outcomes?: ReadonlyArray<{ message?: string }>;
  readonly errors?: readonly PackageImportError[];
};

const IGNORE_DATA_LOSS_WARNINGS_MESSAGE =
  "Use the 'ignoreDataLossWarnings' option to apply the changes anyway.";
const USE_FORCE_FLAG_MESSAGE = "Use the '--force' flag to apply the changes anyway.";

const isDataLossWarning = ({ section, message }: PackageImportError): boolean =>
  section === 'contentTypes' && Boolean(message?.includes('ignoreDataLossWarnings'));

/** Translates a CMS import error, pointing data loss warnings to the `--force` flag instead of the API option */
export const translateErrorMessage = (importError: PackageImportError): string => {
  const message = importError.message ?? '';

  return isDataLossWarning(importError) ?
      message.replace(IGNORE_DATA_LOSS_WARNINGS_MESSAGE, USE_FORCE_FLAG_MESSAGE)
    : message;
};

/** Prints the outcomes and errors of a manifest import; exits when there are errors. */
export function reportImportResult({ outcomes = [], errors = [] }: ImportResult): void {
  if (outcomes.length > 0) {
    console.log(chalk.cyan.bold('\nOutcomes:'));
    for (const outcome of outcomes) {
      console.log(chalk.dim('  -'), chalk.blue(outcome.message));
    }
  }

  if (errors.length > 0) {
    console.log(chalk.red.bold('\nErrors:'));
    for (const error of errors) {
      console.log(chalk.dim('  -'), chalk.red(translateErrorMessage(error)));
    }
    process.exit(1);
  }
}
