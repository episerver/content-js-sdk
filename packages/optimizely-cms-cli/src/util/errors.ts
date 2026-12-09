type PackageImportError = { section?: string | null; message?: string | null };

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
