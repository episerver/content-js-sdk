import { Errors } from '@oclif/core';

/** Base class for all Errors that can happen in the CLI app */
export class OptimizelyCliError extends Error {
  //
}

export const credentialErrors = {
  InvalidCredentials: class InvalidCredentials extends Errors.CLIError {
    constructor() {
      super('The client credentials are invalid', {
        exit: 1,
      });
    }
  },
  MissingCredentials: class MissingCredentials extends Errors.CLIError {
    constructor() {
      super(
        'Credentials not provided. Get the Client ID and Secret from the CMS and define the environment variables `OPTIMIZELY_CMS_CLIENT_ID` and `OPTIMIZELY_CMS_CLIENT_SECRET`',
      );
    }
  },
};

const withDetails = (message: string, details: string[] = []) =>
  [message, ...details.map(detail => `  - ${detail}`)].join('\n');

export const hostingErrors = {
  BuildFailed: class BuildFailed extends Errors.CLIError {
    constructor(command: string, code: number | null, output: string) {
      super(
        `\`${command}\` failed with exit code ${code}. Fix the build, or deploy without building locally with --no-build\n\n${output.trim()}`,
      );
    }
  },
  DeploymentApiError: class DeploymentApiError extends Errors.CLIError {
    constructor(action: string, status: number, errors?: string[]) {
      super(withDetails(`Failed to ${action} (HTTP ${status})`, errors));
    }
  },
  DeploymentFailed: class DeploymentFailed extends Errors.CLIError {
    constructor(id: string, errors?: string[]) {
      super(
        withDetails(
          `Deployment ${id} failed. See the DXP management portal for the full log`,
          errors,
        ),
      );
    }
  },
  DeploymentTimeout: class DeploymentTimeout extends Errors.CLIError {
    constructor(id: string, minutes: number) {
      super(
        `Deployment ${id} did not finish within ${minutes} minutes. It may still be running; check the DXP management portal or raise --timeout`,
      );
    }
  },
  ForbiddenHostingCredentials: class ForbiddenHostingCredentials extends Errors.CLIError {
    constructor(errors?: string[]) {
      super(
        withDetails(
          'The front-end hosting credentials have no access to this project or environment. Check the environment name against the DXP management portal, or create an API key there with the target environment selected',
          errors,
        ),
      );
    }
  },
  InvalidPackageName: class InvalidPackageName extends Errors.CLIError {
    constructor(name: string) {
      super(
        `Invalid package name "${name}". Use only letters, numbers and hyphens, or set it with --name`,
      );
    }
  },
  InvalidPackageVersion: class InvalidPackageVersion extends Errors.CLIError {
    constructor(version: string) {
      super(
        `Invalid package version "${version}". Use only letters, numbers, dots and hyphens, or set it with --version`,
      );
    }
  },
  InvalidProject: class InvalidProject extends Errors.CLIError {
    constructor(problems: string[]) {
      super(
        withDetails('The project cannot be deployed to front-end hosting:', problems),
      );
    }
  },
  InvalidHostingCredentials: class InvalidHostingCredentials extends Errors.CLIError {
    constructor() {
      super(
        'The front-end hosting credentials were rejected. Check `OPTIMIZELY_DXP_CLIENT_KEY` and `OPTIMIZELY_DXP_CLIENT_SECRET` against the API tab of the DXP management portal. If the portal is not on paasportal.episerver.net, set `OPTIMIZELY_DXP_API_URL` to its Deployment API URL',
        { exit: 1 },
      );
    }
  },
  MissingHostingCredentials: class MissingHostingCredentials extends Errors.CLIError {
    constructor(missing: string[]) {
      super(
        `Front-end hosting credentials not provided. Define ${missing.map(name => `\`${name}\``).join(', ')} with the values from the API tab of the DXP management portal. These are not the CMS credentials (\`OPTIMIZELY_CMS_CLIENT_ID\` / \`OPTIMIZELY_CMS_CLIENT_SECRET\`)`,
      );
    }
  },
  RequestTimeout: class RequestTimeout extends Errors.CLIError {
    constructor(action: string, seconds: number) {
      super(`Timed out after ${seconds} s while trying to ${action}`);
    }
  },
  PackageExists: class PackageExists extends Errors.CLIError {
    constructor(name: string) {
      super(
        `A package named ${name} was already uploaded. Deploy again with a different --version`,
      );
    }
  },
};

export type AdsErrorKind =
  | 'invalid' // rejected before sending
  | 'auth'
  | 'source-not-found'
  | 'owned-by-other-origin'
  | 'contended'
  | 'precondition'
  | 'invalid-labels'
  | 'rejected'
  | 'unavailable';

export const adsErrors = {
  /** A failed Opal annotation write; `kind` tells the caller how to react */
  AnnotationError: class AnnotationError extends Errors.CLIError {
    kind: AdsErrorKind;
    /** Current owner of the annotation, for `owned-by-other-origin` */
    owner?: string;
    constructor(kind: AdsErrorKind, message: string, owner?: string) {
      super(message);
      this.kind = kind;
      this.owner = owner;
    }
  },
  MissingAdsConnection: class MissingAdsConnection extends Errors.CLIError {
    constructor(missing: string[]) {
      super(
        `Opal (ADS) connection not configured. Define the environment variables: ${missing.map(name => `\`${name}\``).join(', ')}`,
      );
    }
  },
};
