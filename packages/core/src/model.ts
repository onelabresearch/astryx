export type CellExt = "md" | "html" | "css" | "js" | "json" | "ts" | "unknown";
export type Cell = {
  id: string;
  filename: string;
  title: string;
  ext: CellExt;
  body: string;
  sectionId?: string;
};
export type Section = { id: string; title: string; cellIds: string[] };
export type NotebookSource = { id: string; toml: string; files: Record<string, string> };
export type Runtime = "browser" | "bun";
export type Limits = {
  timeoutMs: number;
  stdoutBytes: number;
  stderrBytes: number;
  resultBytes: number;
};
export type Notebook = {
  id: string;
  title: string;
  description: string;
  runtime: Runtime;
  params: Record<string, number>;
  cells: Cell[];
  limits: Limits;
};
