export type NotebookSource = { id: string; toml: string; files: Record<string, string> };
export interface MountOptions {
  notebook: NotebookSource;
  mode?: "interactive" | "editor" | "viewer";
  autoRun?: boolean;
  storageKey?: string;
  catalog?: { id: string; title: string }[];
  onImport?: (source: NotebookSource) => void;
  onSelect?: (id: string) => void;
  onChange?: (next: NotebookSource) => void;
  localRevision?: string;
}
export interface NotebookHandle {
  run: (cellId?: string) => Promise<void>;
  stop: () => void;
  snapshot: () => NotebookSource;
  save: () => Promise<void>;
  destroy: () => void;
}
export declare function mount(element: HTMLElement, options: MountOptions): NotebookHandle;
export declare function pack(source: NotebookSource): Uint8Array;
export declare function unpack(bytes: Uint8Array): NotebookSource;
export declare function createNotebook(id: string, runtime?: "browser" | "bun"): NotebookSource;
