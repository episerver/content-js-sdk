#!/usr/bin/env node
import {
  spawn,
  spawnSync,
  type ChildProcess,
  type SpawnOptions,
} from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const cliPath = path.join(__dirname, 'cli.js');

// The dev command is run as given, with no shell, so arguments such as `$HOME` or "a b" arrive unchanged.
// Default is "next dev".
const [command, ...commandArgs] =
  process.argv.length > 2 ? process.argv.slice(2) : ['next', 'dev'];

// Generate once before anything starts, so the dev server never sees a missing or stale registry.
const first = spawnSync(process.execPath, [cliPath], { stdio: 'inherit' });
if (first.status !== 0) process.exit(first.status ?? 1);

const isWindows = process.platform === 'win32';
// On POSIX each child leads its own process group, so one signal reaches everything it launched.
// stdin is not passed on: a detached child cannot read the terminal.
const options: SpawnOptions = {
  stdio: ['ignore', 'inherit', 'inherit'],
  detached: !isWindows,
};
const watcher = spawn(process.execPath, [cliPath, '--watch'], options);
// shortcut: Windows needs a shell to run `.cmd` shims, so arguments are not protected there; upgrade if that matters.
const dev = spawn(command, commandArgs, { ...options, shell: isWindows });

// Stops a child and everything it started. Safe to call on a child that has already exited.
function killTree(child: ChildProcess) {
  if (child.pid === undefined) return;
  if (isWindows) {
    spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
    return;
  }
  try {
    process.kill(-child.pid, 'SIGTERM');
  } catch {
    // the group is already gone
  }
}

// When one process ends, stop the other so neither is orphaned.
const children = [watcher, dev];
let code: number | undefined;
const stop = (exitCode?: number | null) => {
  code ??= exitCode ?? 1;
  children.forEach(killTree);
};
for (const child of children) {
  child.on('exit', exitCode => stop(exitCode));
  child.on('error', error => {
    console.error(`[cms-codegen] ✗ ${error.message}`);
    stop(1);
  });
}
process.on('SIGINT', () => stop(0));
process.on('SIGTERM', () => stop(0));
let open = children.length;
for (const child of children) {
  child.on('close', () => {
    if (--open === 0) process.exit(code ?? 0);
  });
}
