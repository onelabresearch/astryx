// Typed imports for workspace modules. Values are installed by the Bun child.
export const { params, cell, display } = globalThis as unknown as {
  params: Record<string, number>;
  cell: <T = unknown>(id: string) => T;
  display: (value: unknown) => void;
};
