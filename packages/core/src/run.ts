export type RunOutput =
  | { kind: "text"; value: string }
  | { kind: "json"; value: unknown }
  | { kind: "table"; value: unknown[] };
export type CellResult = {
  id: string;
  runId: string;
  durationMs: number;
  ok: boolean;
  outputs: RunOutput[];
  stdout: string;
  stderr: string;
  error?: string;
};
