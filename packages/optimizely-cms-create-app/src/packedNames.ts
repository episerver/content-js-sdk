// npm never publishes these files, so templates ship them under the packed name
const PACKED_NAMES = new Map([['.gitignore', 'gitignore']]);

const TARGET_NAMES = new Map(
  [...PACKED_NAMES].map(([target, packed]) => [packed, target]),
);

/** Returns the name a template file is published under. */
export const toPackedName = (name: string): string => PACKED_NAMES.get(name) ?? name;

/** Returns the name a published template file is restored to in the new project. */
export const toTargetName = (name: string): string => TARGET_NAMES.get(name) ?? name;
