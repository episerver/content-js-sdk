/** Data read from one component file. */
export interface FileData {
  contentTypeNames: string[];
  contractNames: string[];
  displayTemplateNames: string[];
  /** One entry per content type or contract that declares a key. */
  keys: { name: string; key: string; baseType?: string; isContentType: boolean }[];
  /** Display templates with the `tag` and `contentType` they declare. */
  templates: { name: string; contentType?: string; tag?: string }[];
  /** Names this file imports, as exported by their source (`import { A as B }` gives `A`). */
  imports: Set<string>;
  hasDefaultExport: boolean;
  /** `export const tag = '...'`, the slot a component fills for its content type. */
  tag?: string;
  /** `export const tag` exists but is not a string literal. */
  badTag?: boolean;
  /** `export const tags = { ... }`, the component's tag variants. */
  hasTags: boolean;
}

/** Everything the registry and type files are built from. */
export interface RegistryData {
  imports: string[];
  contentTypes: string[];
  contracts: string[];
  displayTemplates: string[];
  contentTypeKeys: Set<string>;
  mayContainKeys: Set<string>;
  /** `slot` is the content type key, or `key:tag` for a tagged component. */
  components: { slot: string; local: string; tags?: string }[];
  /** Keys of content types no component was found for. */
  missingComponents: string[];
  /** The project has React component files, so the registry sets up the React component registry. */
  react: boolean;
}
