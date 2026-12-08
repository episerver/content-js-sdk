import fs from 'node:fs';
import path from 'node:path';
import * as p from '@clack/prompts';
import type { CreateOptions, FreshCreateOptions, PackageManager } from './types.js';
import { copyTemplate, getScaffoldDir } from './template.js';
import { getInstallCommand, getRunCommand } from './packageManager.js';
import { exec, hasScript } from './util/general.js';
import { FRAMEWORKS } from './registry.js';

/** Creates a project from a template, optionally with a deploy workflow, and installs it. */
export async function createProject(options: CreateOptions): Promise<void> {
  const targetDir = path.resolve(process.cwd(), options.projectName);

  if (fs.existsSync(targetDir)) {
    p.log.error(`Directory "${options.projectName}" already exists.`);
    process.exit(1);
  }

  const spinner = p.spinner();

  spinner.start('Copying template files...');
  try {
    await copyTemplate(options.template, targetDir, options.projectName);
    spinner.stop('Template files copied.');
  } catch (error) {
    spinner.stop('Failed to copy template.');
    p.log.error(String(error));
    process.exit(1);
  }

  const { projectName, packageManager, skipInstall, ci } = options;
  const canDeploy = hasScript(targetDir, 'deploy');
  const shouldAddWorkflow = ci === 'github' && canDeploy;

  if (shouldAddWorkflow) {
    addDeployWorkflow(targetDir);
  } else if (ci === 'github') {
    p.log.warn(
      'This template cannot be deployed to Optimizely front-end hosting, so no deploy workflow was added.',
    );
  }

  if (!skipInstall) {
    spinner.start('Installing dependencies...');
    try {
      exec(getInstallCommand(packageManager), targetDir);
      spinner.stop('Dependencies installed.');
    } catch {
      spinner.stop('Failed to install dependencies. Run install manually.');
    }
  }

  // Front-end hosting installs with npm or yarn, and `pnpm deploy` is a built-in pnpm command
  const shouldCreateLockFile = canDeploy && packageManager === 'pnpm';

  p.note(
    [
      `cd ${projectName}`,
      ...(skipInstall ? [getInstallCommand(packageManager)] : []),
      '# Configure your CMS credentials in .env',
      getRunCommand(packageManager, 'dev'),
      ...(canDeploy && !shouldCreateLockFile ? deployInstructions(packageManager) : []),
      ...(shouldAddWorkflow ?
        ['# Add the OPTIMIZELY_DXP_* values as GitHub repository secrets']
      : []),
    ].join('\n'),
    'Next steps',
  );

  if (shouldCreateLockFile) {
    p.log.warn(
      'Optimizely front-end hosting installs with npm or yarn. Before deploying, create a lock file with `npm install --package-lock-only`.',
    );
  }

  p.outro('Your project is ready!');
}

function addDeployWorkflow(targetDir: string): void {
  const workflowsDir = path.join(targetDir, '.github', 'workflows');

  fs.mkdirSync(workflowsDir, { recursive: true });
  fs.copyFileSync(
    path.join(getScaffoldDir(), 'github', 'deploy-optimizely.yml'),
    path.join(workflowsDir, 'deploy-optimizely.yml'),
  );
}

const deployInstructions = (packageManager: PackageManager) => [
  '# Deploy to Optimizely front-end hosting (credentials in .env)',
  `${getRunCommand(packageManager, 'deploy')}${packageManager === 'npm' ? ' --' : ''} --env Test1`,
];

/** Runs the framework's own create command and returns the new project's folder. */
export async function createFreshProject(options: FreshCreateOptions): Promise<string> {
  const targetDir = path.resolve(process.cwd(), options.projectName);

  if (fs.existsSync(targetDir)) {
    p.log.error(`Directory "${options.projectName}" already exists.`);
    process.exit(1);
  }

  const framework = FRAMEWORKS.find(it => it.key === options.framework);
  if (!framework) {
    p.log.error(`Unknown framework: ${options.framework}`);
    process.exit(1);
  }

  p.log.info(`Creating ${framework.label} project...`);
  try {
    exec(`${framework.createCommand} ${options.projectName}`, process.cwd(), {
      interactive: true,
    });
  } catch {
    p.log.error(
      `Failed to create ${framework.label} project. Make sure ${framework.createCommand.split(' ')[1]} is available.`,
    );
    process.exit(1);
  }

  if (!fs.existsSync(targetDir)) {
    p.log.error(`Project directory "${options.projectName}" was not created.`);
    process.exit(1);
  }

  p.log.success(`${framework.label} project created.`);
  return targetDir;
}
