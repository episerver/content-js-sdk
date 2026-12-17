import { Args, Flags } from '@oclif/core';
import * as path from 'node:path';
import chalk from 'chalk';
import { confirm, select } from '@inquirer/prompts';
import { BaseCommand } from '../../baseCommand.js';
import { createApiClient, type RestApiClient } from '../../service/cmsRestClient.js';
import { checkApplications } from '../../service/applicationService.js';
import {
  findMissingContent,
  processContentWithApplications,
} from '../../service/contentService.js';
import { deleteItems } from '../../service/deleteService.js';
import { findLocalesToSync, syncLocales } from '../../service/localeService.js';
import {
  buildManifest,
  fetchManifest,
  uploadManifest,
} from '../../service/manifestService.js';
import { readPatchState, recordState } from '../../service/patchState.js';
import { reportImportResult } from '../../util/errors.js';
import { isInteractive, pluralize } from '../../util/general.js';
import {
  hashApplications,
  hashItems,
  hashServerItems,
  normalizeManifest,
  pickItems,
  withoutServerManagedFields,
} from '../../util/normalizeManifest.js';
import { classifyItems, hasStatus, type ItemStatus } from '../../util/patchStatus.js';
import {
  printConflictDetails,
  printPatchReport,
  serverChangesOf,
} from '../../util/patchReport.js';

type ConflictChoice = 'overwrite' | 'skip' | 'abort';

const SHOW_CHOICE = { name: 'Show the differences', value: 'show' as const };
const DECISION_CHOICES: Array<{ name: string; value: ConflictChoice }> = [
  { name: 'Overwrite them with the local version', value: 'overwrite' },
  { name: 'Skip them and push the rest', value: 'skip' },
  { name: 'Abort without pushing anything', value: 'abort' },
];

const idsOf = (statuses: ItemStatus[]) => statuses.map(it => it.id);

const idsWith = (statuses: ItemStatus[], ...wanted: Array<ItemStatus['status']>) =>
  idsOf(statuses.filter(hasStatus(...wanted)));

// an item already missing from the CMS is as good as deleted; refusals fail the run
const deleteRemovedItems = async (client: RestApiClient, ids: string[]) => {
  const outcomes = await deleteItems(client, ids);
  const deletedIds = ids.filter(id => outcomes[id] !== 'failed');

  if (deletedIds.length < ids.length) process.exitCode = 1;
  return deletedIds;
};

const askAboutConflicts = <T extends string>(
  count: number,
  choices: Array<{ name: string; value: T }>,
) =>
  select<T>({
    message: `Conflicting changes in ${count} ${pluralize(count, 'item')}. What should patch do?`,
    choices,
  });

const askForDecision = async (
  count: number,
  showDetails: () => void,
): Promise<ConflictChoice> => {
  const choice = await askAboutConflicts(count, [SHOW_CHOICE, ...DECISION_CHOICES]);

  if (choice !== 'show') return choice;

  showDetails();
  // the details never change, so they are offered once
  return askAboutConflicts(count, DECISION_CHOICES);
};

const exitOnConflicts = (): never => {
  console.error(chalk.red('\nNothing was pushed because of the conflicts above.'));
  console.error(
    chalk.dim(
      'Run config pull to review the server version, then use --overwrite to push the local version or --skipConflicts to push the rest.',
    ),
  );
  return process.exit(1);
};

// aborting at the prompt is the user's choice, not a failure
const exitOnAbort = (): never => {
  console.log(chalk.green('Patch aborted, nothing was pushed.'));
  return process.exit(0);
};

const resolveConflicts = async (
  count: number,
  flags: { overwrite: boolean; skipConflicts: boolean },
  showDetails: () => void,
): Promise<ConflictChoice> => {
  if (count === 0 || flags.overwrite) return 'overwrite';
  if (flags.skipConflicts) return 'skip';
  if (isInteractive()) {
    const choice = await askForDecision(count, showDetails);
    return choice === 'abort' ? exitOnAbort() : choice;
  }

  // without a prompt the details are the only way to see what blocks the push
  showDetails();
  return exitOnConflicts();
};

const shouldDeleteRemoved = async (count: number, deleteRemoved: boolean) => {
  if (count === 0) return false;
  if (deleteRemoved) return true;
  if (isInteractive()) {
    return confirm({
      message: `Delete the ${count} ${pluralize(count, 'item')} removed from your config from the CMS? This cannot be undone.`,
      default: false,
    });
  }

  console.log(
    chalk.dim('Pass --deleteRemoved to delete the items that are still in the CMS.'),
  );
  return false;
};

export default class ConfigPatch extends BaseCommand<typeof ConfigPatch> {
  static override args = {
    file: Args.string({
      description: 'configuration file',
      default: './optimizely.config.mjs',
    }),
  };
  static override flags = {
    dryRun: Flags.boolean({
      description: 'report what would be pushed without sending anything to the server',
    }),
    force: Flags.boolean({
      description:
        'Force updates the content type even though the changes might result in data loss.',
    }),
    overwrite: Flags.boolean({
      description:
        'push items that also changed on the server, replacing the server version',
      exclusive: ['skipConflicts'],
    }),
    skipConflicts: Flags.boolean({
      description: 'push everything except items that also changed on the server',
      exclusive: ['overwrite'],
    }),
    deleteRemoved: Flags.boolean({
      description:
        'delete items removed from the config that are still in the CMS, without asking',
    }),
  };
  static override description =
    'Push only the content types, display templates and property groups that changed since the last push';
  static override examples = [
    '<%= config.bin %> <%= command.id %>',
    '<%= config.bin %> <%= command.id %> --dryRun',
    '<%= config.bin %> <%= command.id %> --skipConflicts',
  ];

  async run(): Promise<void> {
    const { args, flags } = await this.parse(ConfigPatch);
    const configFilePath = path.resolve(process.cwd(), args.file);

    const { manifest, applications, content, locale } = await buildManifest(
      configFilePath,
      { log: false },
    );

    // hashed before syncing: the application sync fills in entry points and preview formats
    const applicationHashes = hashApplications(applications);
    // like push, content is only synced alongside applications
    const checkedContent = applications.length > 0 ? content : [];

    const restClient = await createApiClient(flags.host);
    // content and locales are only ever created, so the CMS itself says which are missing
    const [serverManifest, stored, missingContent, localesToSync] = await Promise.all([
      fetchManifest(restClient),
      readPatchState(configFilePath, flags.host),
      findMissingContent(checkedContent, restClient),
      findLocalesToSync(locale, restClient),
    ]);

    const localItems = normalizeManifest(manifest);
    const normalizedServerItems = normalizeManifest(serverManifest);
    // the server items as compared with local ones, for the in-sync check and conflict details
    const serverItems = withoutServerManagedFields(normalizedServerItems, localItems);
    const localHashes = hashItems(localItems);
    // independent of the local config, so a local edit can't look like a server change
    const serverHashes = hashServerItems(normalizedServerItems);
    const statuses = classifyItems(
      { local: localHashes, server: serverHashes, serverAsLocal: hashItems(serverItems) },
      stored.items,
    );
    const serverChanges = serverChangesOf(serverManifest);

    const changedApplications = applications.filter(
      it => applicationHashes[String(it.key)] !== stored.applications?.[String(it.key)],
    );
    // missing content is created, and a synced application needs the content it uses as entry point
    const neededKeys = new Set([
      ...missingContent.map(it => it.key),
      ...changedApplications.map(it => it.entryPoint),
    ]);
    const contentToSync = content.filter(it => neededKeys.has(it.key));
    const syncs = {
      applications: {
        items: changedApplications,
        total: applications.length,
        firstSync: !stored.applications,
      },
      content: { items: missingContent, total: checkedContent.length },
      locales: { items: localesToSync, total: locale.length },
    };
    const shouldSyncApplications = changedApplications.length > 0;

    printPatchReport({ statuses, serverChanges, syncs });

    if (flags.dryRun) return;

    const conflicts = statuses.filter(hasStatus('conflict'));
    const choice = await resolveConflicts(conflicts.length, flags, () =>
      printConflictDetails({ conflicts, serverChanges, localItems, serverItems }),
    );
    const pushIds = [
      ...idsWith(statuses, 'changed', 'new'),
      ...(choice === 'overwrite' ? idsOf(conflicts) : []),
    ];

    if (choice === 'skip') {
      console.warn(
        chalk.yellow(
          `Skipping ${conflicts.length} conflicting ${pluralize(conflicts.length, 'item')}.`,
        ),
      );
    }

    // every question comes before the first change
    const removedIds = idsWith(statuses, 'removed');
    const isDeletingRemoved = await shouldDeleteRemoved(
      removedIds.length,
      flags.deleteRemoved,
    );
    const hasNothingToSync = Object.values(syncs).every(it => it.items.length === 0);

    if (pushIds.length === 0 && hasNothingToSync && !isDeletingRemoved) {
      console.log(chalk.green('Nothing to push.'));
    }

    const result =
      pushIds.length > 0 ?
        await uploadManifest(restClient, pickItems(manifest, pushIds), flags.force)
      : undefined;
    if (localesToSync.length > 0) await syncLocales(locale, restClient);

    // unchanged applications and existing content are left alone, like unchanged content types
    if (shouldSyncApplications) {
      await checkApplications(changedApplications, contentToSync, flags.host);
    } else if (missingContent.length > 0) {
      await processContentWithApplications(contentToSync, [], flags.host);
    }
    if (result) reportImportResult(result);

    const deletedIds =
      isDeletingRemoved ? await deleteRemovedItems(restClient, removedIds) : [];
    const update = {
      local: localHashes,
      record: [...pushIds, ...idsWith(statuses, 'inSync')],
      drop: [...idsWith(statuses, 'gone'), ...deletedIds],
      ...(shouldSyncApplications ? { applications: applicationHashes } : {}),
      // after an upload the server copy is read back; otherwise the fetched one is current
      ...(result ? {} : { server: serverHashes }),
    };

    // anything pushed is also in `record`
    if (update.record.length > 0 || update.drop.length > 0 || shouldSyncApplications) {
      await recordState({ configFilePath, host: flags.host, restClient }, update);
    }
  }
}
