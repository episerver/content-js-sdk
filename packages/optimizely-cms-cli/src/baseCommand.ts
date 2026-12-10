import { Command, Flags, type Interfaces } from '@oclif/core';
import { OptimizelyCliError } from './service/error.js';

export type Flags<T extends typeof Command> = Interfaces.InferredFlags<
  (typeof BaseCommand)['baseFlags'] & T['flags']
>;
export type Args<T extends typeof Command> = Interfaces.InferredArgs<T['args']>;

// The fields of oclif's flag parsing errors that are read here
type FlagsParseError = {
  parse?: {
    input?: { flags?: Record<string, { name: string; required?: boolean }> };
    output?: { flags?: Record<string, unknown> };
  };
};

/**
 * Handle errors related to invalid flags (missing flags or too many of them)
 */
function handleFlagsError(error: FlagsParseError) {
  const flagsSettings = error.parse?.input?.flags;

  // Flags given by the user
  const userFlags = error.parse?.output?.flags;

  if (!flagsSettings || !userFlags) return;

  const requiredFlags = Object.values(flagsSettings)
    .filter(it => it.required)
    .map(it => it.name);
  const givenFlags = Object.keys(userFlags);
  const missingFlags = requiredFlags.filter(it => !givenFlags.includes(it));

  if (missingFlags.length === 1) {
    throw new OptimizelyCliError(`Missing required flag --${missingFlags[0]}`);
  }

  if (missingFlags.length > 1) {
    const missingFlagsString = missingFlags.map(it => `--${it}`).join(',');
    throw new OptimizelyCliError('Missing required flags: ' + missingFlagsString);
  }
}

/** Base class with flags and common error handling for all commands */
export abstract class BaseCommand<T extends typeof Command> extends Command {
  // define flags that can be inherited by any command that extends BaseCommand
  static baseFlags = {
    host: Flags.string({
      description:
        'CMS instance URL including scheme. For example: `https://my-instance.cms.optimizely.com`',
    }),
  };

  protected flags!: Flags<T>;
  protected args!: Args<T>;

  protected async catch(
    error: Error & FlagsParseError & { exitCode?: number },
  ): Promise<unknown> {
    handleFlagsError(error);

    return super.catch(error);
  }
}
