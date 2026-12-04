import path from 'node:path';
import type { FileData, RegistryData } from './types.js';

export interface ParsedFile {
  file: string;
  parsed: FileData;
  importPath: string;
}

/** Names the generated registry declares or imports itself; an exported name that matches one is imported under an alias. */
export const REGISTRY_NAMES = [
  'contentTypes',
  'displayTemplates',
  'components',
  'initRegistry',
  'extraComponents',
  'ComponentType',
  'BlankExperienceContentType',
  'BlankSectionContentType',
  'initContentTypeRegistry',
  'initDisplayTemplateRegistry',
  'initReactComponentRegistry',
];

const stripSuffix = (name: string) => name.replace(/ContentType$/, '');
const ownTypes = ({ parsed }: ParsedFile) => parsed.keys.filter(k => k.isContentType);

/**
 * Pick the content type slot a file's default export fills, or undefined when none is found.
 * In order: the file's own content type, a tagged display template it imports, its file name, a content type it imports.
 * `rank` is 1 for an import-only match, so a helper file never beats a file matched more directly.
 * shortcut: a file with several keyed content types gets no component; upgrade if that is common.
 */
function resolveSlot(
  { file, parsed }: ParsedFile,
  own: FileData['keys'],
  typeKeys: Map<string, string>,
  templates: Map<string, FileData['templates'][number]>,
): { key: string; tag?: string; rank: number } | undefined {
  if (own.length === 1) return { key: own[0].key, tag: parsed.tag, rank: 0 };

  const imported = [...parsed.imports];
  const tagged = imported.map(n => templates.get(n)).filter(t => t?.contentType && t.tag);
  if (tagged.length === 1)
    return { key: tagged[0]!.contentType!, tag: tagged[0]!.tag, rank: 0 };

  const base = path.basename(file).replace(/\.\w+$/, '');
  const byName = [...typeKeys].find(
    ([name, key]) => key === base || stripSuffix(name) === base,
  );
  if (byName) return { key: byName[1], tag: parsed.tag, rank: 0 };

  const types = imported.filter(n => typeKeys.has(n));
  if (types.length === 1)
    return { key: typeKeys.get(types[0])!, tag: parsed.tag, rank: 1 };
}

/**
 * Register each file's default export as the component for its slot (`Key` or `Key:tag`).
 * Direct matches go before import-only ones, so a helper file never takes a slot from the real component;
 * a later duplicate is ignored, with a warning unless it lost to a file's own content type.
 */
export function matchComponents(
  parsedFiles: ParsedFile[],
  typeKeys: Map<string, string>,
  templates: Map<string, FileData['templates'][number]>,
  data: RegistryData,
  root: string,
): string[] {
  const warnings: string[] = [];
  const rel = (f: string) => path.relative(root, f);
  const candidates = parsedFiles.flatMap(pf => {
    const own = ownTypes(pf);
    if (!pf.parsed.hasDefaultExport || own.length > 1) return [];
    if (pf.parsed.badTag) {
      warnings.push(`tag must be a string literal in ${rel(pf.file)}, skipping it`);
      return [];
    }
    const resolved = resolveSlot(pf, own, typeKeys, templates);
    return resolved ? [{ pf, own, resolved }] : [];
  });
  // own-type files first, then other direct matches, then import-only; path order inside each
  const rankOf = ({ own, resolved }: (typeof candidates)[number]) =>
    own.length === 1 ? 0 : resolved.rank + 1;
  candidates.sort((a, b) => rankOf(a) - rankOf(b));
  const slots = new Map<string, boolean>(); // slot -> claimed by a file's own content type
  const claimedKeys = new Set<string>();
  const taken = new Set([
    ...REGISTRY_NAMES,
    ...data.contentTypes,
    ...data.contracts,
    ...data.displayTemplates,
  ]);

  for (const { pf, own, resolved } of candidates) {
    const { file, parsed, importPath } = pf;
    const slot = resolved.tag ? `${resolved.key}:${resolved.tag}` : resolved.key;
    if (slots.has(slot)) {
      if (!slots.get(slot)) {
        warnings.push(`'${slot}' already has a component, ignoring ${rel(file)}`);
      }
      continue;
    }
    slots.set(slot, own.length === 1);
    claimedKeys.add(resolved.key);

    let local =
      own.length === 1 ?
        stripSuffix(own[0].name) + 'Component'
      : slot.replace(/\W/g, '_') + 'Component';
    while (taken.has(local)) local += '_'; // never shadow an exported type or template
    taken.add(local);
    let tags = parsed.hasTags ? `${local}Tags` : undefined;
    while (tags && taken.has(tags)) tags += '_';
    if (tags) taken.add(tags);
    data.imports.push(
      `import ${local}${tags ? `, { tags as ${tags} }` : ''} from '${importPath}';`,
    );
    data.components.push({ slot, local, tags });
  }

  data.missingComponents = [...typeKeys.values()].filter(k => !claimedKeys.has(k));
  return warnings;
}
