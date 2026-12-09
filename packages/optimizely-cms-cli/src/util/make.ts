import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

type FileToWrite = { path: string; content: string };

/** Extracts relative path by removing output directory prefix */
export const getRelevantPath = (fullPath: string, outputDir: string): string =>
  fullPath.replace(outputDir, '').slice(1);

/** Creates multiple directories recursively */
export const makeDirs = (
  dirs: string[],
  path: string,
): Promise<Array<string | undefined>> =>
  Promise.all(dirs.map(it => mkdir(join(path, it), { recursive: true })));

/** Writes a file to disk */
export const makeFile = (file: FileToWrite): Promise<void> =>
  writeFile(file.path, file.content, 'utf-8');

/** Writes multiple files to disk */
export const makeFiles = (files: FileToWrite[]): Promise<void[]> =>
  Promise.all(files.map(makeFile));
