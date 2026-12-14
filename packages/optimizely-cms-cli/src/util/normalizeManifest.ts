import { createHash } from 'node:crypto';
import { isObject } from './general.js';

/** Manifest sections whose items are tracked individually */
export type ManifestSection = 'contentTypes' | 'displayTemplates' | 'propertyGroups';

type Item = Record<string, unknown>;
type AnyManifest = Partial<Record<ManifestSection, Item[] | null>>;

/** Every manifest section, in upload order */
export const SECTIONS: ManifestSection[] = [
  'contentTypes',
  'displayTemplates',
  'propertyGroups',
];

const READ_ONLY_FIELDS = [
  'source',
  'created',
  'createdBy',
  'lastModified',
  'lastModifiedBy',
];

/** Turns a field value into the form the server stores it in */
type Format = (value: unknown) => unknown;

/**
 * How the server stores one kind of item: the values it returns for fields the config
 * left out, and the fields it stores in another format than the config wrote them.
 */
type Rule = { defaults?: Item; formats?: Partial<Record<string, Format>> };

const ISO_DATE_TIME =
  /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})?)?$/;
const TIME_WITHOUT_OFFSET = /T[\d:.]+$/;

function toUtc(value: unknown): unknown {
  if (typeof value !== 'string' || !ISO_DATE_TIME.test(value)) return value;

  // the server reads a time without an offset as UTC, `Date` as local time
  const date = new Date(TIME_WITHOUT_OFFSET.test(value) ? `${value}Z` : value);

  return Number.isNaN(date.getTime()) ? value : date.toISOString();
}

// probed against GET /manifest: defaults 2026-11, formats 2026-12
const CONTENT_TYPE_RULE: Rule = {
  defaults: {
    isContract: false,
    sortOrder: 0,
    properties: {},
    mayContainTypes: [],
    mediaFileExtensions: [],
    compositionBehaviors: [],
    contracts: [],
  },
};
const CONTRACT_RULE: Rule = {
  defaults: { ...CONTENT_TYPE_RULE.defaults, mayContainTypes: ['*'] },
};
const PROPERTY_RULE: Rule = {
  defaults: {
    isLocalized: false,
    isRequired: false,
    group: 'Content',
    sortOrder: 0,
    displayMode: 'available',
    allowedTypes: [],
    restrictedTypes: [],
  },
};
const ARRAY_ITEMS_RULE: Rule = { defaults: { allowedTypes: [], restrictedTypes: [] } };
const DISPLAY_TEMPLATE_RULE: Rule = { defaults: { isDefault: false, settings: {} } };

// added to the property rule by property type; only their formats apply to array items
const PROPERTY_TYPE_RULES: Partial<Record<string, Rule>> = {
  richText: { defaults: { editorSettings: { preset: 'expanded' } } },
  dateTime: { formats: { minimum: toUtc, maximum: toUtc } },
};

// fields the server sets on its own, compared only when the local item asks for this value
const SERVER_MANAGED_FIELDS: Partial<Record<ManifestSection, Item>> = {
  // the CMS keeps one default template per content type and ignores `isDefault: false`
  displayTemplates: { isDefault: true },
};

// keys sorted and null fields dropped at every level, so equal content serialises equally
const canonical = (value: unknown): unknown =>
  Array.isArray(value) ? value.map(canonical)
  : isObject(value) ?
    Object.fromEntries(
      Object.keys(value)
        .sort()
        .filter(key => value[key] != null)
        .map(key => [key, canonical(value[key])]),
    )
  : value;

const isEqual = (a: unknown, b: unknown) =>
  JSON.stringify(canonical(a)) === JSON.stringify(canonical(b));

const digest = (text: string) => createHash('sha256').update(text).digest('hex');

const withoutReadOnlyFields = (item: Item): Item =>
  Object.fromEntries(
    Object.entries(item).filter(([key]) => !READ_ONLY_FIELDS.includes(key)),
  );

// formats first, so a reformatted value can match its default
const applyRule = (item: Item, { defaults = {}, formats = {} }: Rule): Item =>
  Object.fromEntries(
    Object.entries(item)
      .map(([key, value]) => [key, formats[key]?.(value) ?? value] as const)
      .filter(([key, value]) => !(key in defaults && isEqual(value, defaults[key]))),
  );

const withoutUnrequestedFields = (
  serverItem: Item,
  localItem: Item | undefined,
  managed: Item = {},
): Item =>
  Object.fromEntries(
    Object.entries(serverItem).filter(
      ([key]) => !(key in managed) || isEqual(localItem?.[key], managed[key]),
    ),
  );

const mergeRules = (base: Rule, extra: Rule = {}): Rule => ({
  defaults: { ...base.defaults, ...extra.defaults },
  formats: { ...base.formats, ...extra.formats },
});

const mapValues = (item: Item, mapper: (value: Item) => Item): Item =>
  Object.fromEntries(
    Object.entries(item).map(([key, value]) => [
      key,
      isObject(value) ? mapper(value) : value,
    ]),
  );

const typeRule = (property: Item): Rule | undefined =>
  PROPERTY_TYPE_RULES[String(property.type)];

const normalizeArrayItems = (items: Item): Item =>
  applyRule(items, mergeRules(ARRAY_ITEMS_RULE, { formats: typeRule(items)?.formats }));

const normalizeProperty = (property: Item): Item => {
  const normalized = applyRule(property, mergeRules(PROPERTY_RULE, typeRule(property)));

  return isObject(normalized.items) ?
      { ...normalized, items: normalizeArrayItems(normalized.items) }
    : normalized;
};

const normalizeContentType = (contentType: Item): Item => {
  const normalized = applyRule(
    contentType,
    contentType.isContract === true ? CONTRACT_RULE : CONTENT_TYPE_RULE,
  );

  return isObject(normalized.properties) ?
      { ...normalized, properties: mapValues(normalized.properties, normalizeProperty) }
    : normalized;
};

const NORMALIZERS: Record<ManifestSection, (item: Item) => Item> = {
  contentTypes: normalizeContentType,
  displayTemplates: item => applyRule(item, DISPLAY_TEMPLATE_RULE),
  // the local mapper always sends every property group field
  propertyGroups: item => item,
};

/** Identifies a manifest item across sections, e.g. `contentTypes:Hero` */
export const itemId = (section: ManifestSection, key: unknown): string =>
  `${section}:${String(key)}`;

/** Splits an item id back into its section and key. */
export const parseItemId = (id: string): { section: ManifestSection; key: string } => {
  const separator = id.indexOf(':');

  return {
    section: id.slice(0, separator) as ManifestSection,
    key: id.slice(separator + 1),
  };
};

const SECTION_LABELS: Record<ManifestSection, string> = {
  contentTypes: 'content type',
  displayTemplates: 'display template',
  propertyGroups: 'property group',
};

/** Names an item for people, e.g. `Hero (content type)` */
export const itemLabel = (id: string): string => {
  const { section, key } = parseItemId(id);
  return `${key} (${SECTION_LABELS[section]})`;
};

/** Maps every item of a manifest, keyed by item id. */
export const mapItemsById = <T extends { key?: unknown }, TResult>(
  manifest: Partial<Record<ManifestSection, T[] | null>>,
  mapper: (item: T, section: ManifestSection) => TResult,
): Record<string, TResult> =>
  Object.fromEntries(
    SECTIONS.flatMap(section =>
      (manifest[section] ?? []).map(item => [
        itemId(section, item.key),
        mapper(item, section),
      ]),
    ),
  );

/**
 * Brings a local or server manifest item to one comparable shape: read-only fields,
 * nulls and server defaults removed, keys sorted.
 */
export const normalizeItem = (section: ManifestSection, item: Item): Item =>
  canonical(NORMALIZERS[section](withoutReadOnlyFields(item))) as Item;

/** Normalises every item of a local or server manifest, keyed by item id. */
export const normalizeManifest = (manifest: AnyManifest): Record<string, Item> =>
  mapItemsById(manifest, (item, section) => normalizeItem(section, item));

/**
 * Drops the fields the server sets on its own from normalised server items, except where the
 * matching local item asks for the value. Without local items, they are always dropped.
 */
export const withoutServerManagedFields = (
  serverItems: Record<string, Item>,
  localItems: Record<string, Item> = {},
): Record<string, Item> =>
  Object.fromEntries(
    Object.entries(serverItems).map(([id, item]) => [
      id,
      withoutUnrequestedFields(
        item,
        localItems[id],
        SERVER_MANAGED_FIELDS[parseItemId(id).section],
      ),
    ]),
  );

/** Hashes any JSON value independently of key order. */
export const hashValue = (value: unknown): string =>
  digest(JSON.stringify(canonical(value)) ?? '');

/** Hashes the normalised item, so a local item and its server copy hash equally when in sync. */
export const hashItem = (section: ManifestSection, item: Item): string =>
  digest(JSON.stringify(normalizeItem(section, item)));

/** Hashes items that are already normalised, keyed like the input. */
export const hashItems = (items: Record<string, Item>): Record<string, string> =>
  Object.fromEntries(
    Object.entries(items).map(([id, item]) => [id, digest(JSON.stringify(item))]),
  );

/** Hashes every item of a local or server manifest, keyed by item id. */
export const hashManifest = (manifest: AnyManifest): Record<string, string> =>
  hashItems(normalizeManifest(manifest));

/** Hashes normalised server items without the fields the server sets on its own, to detect server changes. */
export const hashServerItems = (
  serverItems: Record<string, Item>,
): Record<string, string> => hashItems(withoutServerManagedFields(serverItems));

/** Hashes each application, keyed by application key. */
export const hashApplications = (
  applications: Array<{ key?: string }>,
): Record<string, string> =>
  Object.fromEntries(
    applications.map(application => [String(application.key), hashValue(application)]),
  );

/** A field whose value differs between a local item and its server copy */
export type FieldDifference = { path: string; local: unknown; server: unknown };

/** Lists the fields that differ between two normalised items, by dotted path. */
export const diffItems = (
  local: unknown,
  server: unknown,
  path = '',
): FieldDifference[] =>
  isObject(local) && isObject(server) ?
    [...new Set([...Object.keys(local), ...Object.keys(server)])]
      .sort()
      .flatMap(key => diffItems(local[key], server[key], path ? `${path}.${key}` : key))
  : isEqual(local, server) ? []
  : [{ path, local, server }];

/** Keeps only the manifest items with the given ids. */
export const pickItems = <T extends Record<ManifestSection, Array<{ key?: string }>>>(
  manifest: T,
  ids: string[],
): T => {
  const wanted = new Set(ids);

  return {
    ...manifest,
    ...Object.fromEntries(
      SECTIONS.map(section => [
        section,
        manifest[section].filter(item => wanted.has(itemId(section, item.key))),
      ]),
    ),
  };
};
