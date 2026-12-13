declare const params: Record<string, number>;
declare function cell<T = unknown>(id: string): T;
declare function display(value: unknown): void;
declare const ctx: {
  text(value: unknown): void;
  json(value: unknown): void;
  table(rows: unknown[]): void;
  data: {
    path(...parts: string[]): string;
    text(path: string): Promise<string>;
    json<T = unknown>(path: string): Promise<T>;
  };
  out: {
    path(...parts: string[]): string;
    writeText(path: string, value: string): Promise<void>;
    writeJson(path: string, value: unknown): Promise<void>;
  };
};
