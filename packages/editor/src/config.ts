import { parse, stringify } from "smol-toml";
export type Size = { width: number | "100%"; height: number | "auto" };
export type Config = { display: Size & { code: boolean }; cells: Record<string, Partial<Size>> };
export type Controls = Record<string, number>;
export const defaults = (): Config => ({
  display: { width: "100%", height: "auto", code: true },
  cells: {},
});

function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value) || value instanceof Date)
    throw Error("Expected a settings table.");
  return value as Record<string, unknown>;
}
function size(input: unknown, base = false) {
  const table = object(input);
  const result: Partial<Size> = {};
  for (const [key, value] of Object.entries(table)) {
    if (base && key === "code" && typeof value === "boolean") continue;
    if (key !== "width" && key !== "height")
      throw Error("Unknown or invalid display setting " + key);
    if (key === "width" && value === "100%") result.width = value;
    else if (key === "height" && value === "auto") result.height = value;
    else if (
      typeof value === "number" &&
      Number.isInteger(value) &&
      value >= (key === "width" ? 260 : 100) &&
      value <= 4096
    )
      result[key] = value;
    else
      throw Error(
        "Use " +
          (key === "width" ? "260–4096 px or 100%" : "100–4096 px or auto") +
          " for " +
          key +
          ".",
      );
  }
  return result;
}
export function validate(display: unknown, cells: unknown, ids: string[]) {
  const result = defaults();
  Object.assign(result.display, size(display, true));
  if (typeof object(display).code === "boolean")
    result.display.code = object(display).code as boolean;
  for (const [id, settings] of Object.entries(object(cells))) {
    if (!ids.includes(id)) throw Error("Unknown cell " + id);
    const override = size(settings);
    if (Object.keys(override).length) result.cells[id] = override;
  }
  return result;
}

export function configure(
  dialog: HTMLDialogElement,
  title: string,
  files: string[],
  config: Config,
  params: Controls,
  apply: (cfg: Config, values: Controls) => void,
  index?: number,
) {
  const ids = files.map((f) => f.slice(0, 3));
  const local = index !== undefined;
  const id = ids[index ?? 0];
  let draft = structuredClone(config),
    values = { ...params };
  let raw = false;
  dialog.innerHTML = `<header><strong>${local ? files[index] : "Notebook config"}</strong><button aria-label="Close config" data-do="close">✕</button></header>
  <form><div class="tabs" ${local ? "hidden" : ""}><button type="button" class="active">Settings</button><button type="button">Display &amp; params TOML</button></div>
  <div class="fields"></div><div class="error" role="alert" hidden></div>
  <div class="actions"><button type="button" class="reset">${local ? "Use defaults" : "Reset display"}</button><button type="submit" data-do="apply">Apply</button></div></form>`;
  const form = dialog.querySelector("form")!;
  const [visual, toml] = form.querySelectorAll<HTMLButtonElement>(".tabs button");
  const fields = form.querySelector<HTMLElement>(".fields")!;
  const error = form.querySelector<HTMLElement>(".error")!;
  function paint() {
    error.hidden = true;
    visual.classList.toggle("active", !raw);
    toml.classList.toggle("active", raw);
    if (raw) {
      fields.innerHTML =
        '<textarea aria-label="Edit astryx.toml" spellcheck="false" autocapitalize="off"></textarea>';
      fields.querySelector("textarea")!.value = stringify({
        title,
        version: "1",
        display: draft.display,
        params: values,
        ...(Object.keys(draft.cells).length ? { cells: draft.cells } : {}),
      });
      return;
    }
    const sizes = local ? (draft.cells[id] ?? {}) : draft.display;
    fields.innerHTML = `<h3>${local ? "Output override" : "Output defaults"}</h3>
      <div class="fields-row">${(["width", "height"] as const).map((key) => `<label>${key}<input name="${key}" placeholder="${draft.display[key]}" value="${sizes[key] ?? ""}"></label>`).join("")}</div>
      <p>${local ? "Leave a field blank to inherit the notebook setting." : "Use pixels, 100% width or auto height. Cell overrides take precedence."}</p>
      ${
        local
          ? ""
          : `<label class="toggle"><input name="code" type="checkbox" ${draft.display.code ? "checked" : ""}> Show code by default</label>
      <h3>Parameters</h3><div class="fields-row">${Object.entries(values)
        .map(
          ([key, value]) =>
            `<label>${key}<input name="param-${key}" type="number" step="any" value="${value}" required></label>`,
        )
        .join("")}</div>`
      }`;
  }
  function read() {
    if (raw) {
      const data = parse(fields.querySelector("textarea")!.value);
      if (
        data.title !== title ||
        data.version !== "1" ||
        Object.keys(data).some(
          (k) => !["title", "version", "params", "display", "cells"].includes(k),
        )
      )
        throw Error("Keep the notebook title and version. Edit display, params and cells.");
      const input = object(data.params);
      if (
        Object.keys(input).length !== Object.keys(params).length ||
        Object.keys(params).some((k) => typeof input[k] !== "number" || !Number.isFinite(input[k]))
      )
        throw Error("Keep the numeric parameters shown in Settings.");
      draft = validate(data.display, data.cells ?? {}, ids);
      values = input as Controls;
    } else {
      const data = new FormData(form);
      const dims: Record<string, unknown> = {};
      for (const key of ["width", "height"]) {
        const v = String(data.get(key)).trim();
        if (v) dims[key] = /^\d+$/.test(v) ? Number(v) : v;
      }
      draft = local
        ? validate(draft.display, { ...draft.cells, [id]: dims }, ids)
        : validate({ ...dims, code: data.has("code") }, draft.cells, ids);
      if (!local)
        for (const key of Object.keys(params)) values[key] = Number(data.get("param-" + key));
    }
  }
  function attempt(fn: () => void) {
    try {
      fn();
    } catch (e) {
      error.hidden = false;
      error.textContent = (e as Error).message;
    }
  }
  visual.onclick = toml.onclick = (e) =>
    attempt(() => {
      if (!form.reportValidity() || raw === (e.currentTarget === toml)) return;
      read();
      raw = !raw;
      paint();
    });
  form.querySelector<HTMLButtonElement>(".reset")!.onclick = () => {
    if (local) delete draft.cells[id];
    else draft = defaults();
    raw = false;
    paint();
  };
  form.onsubmit = (e) => {
    e.preventDefault();
    attempt(() => {
      read();
      apply(draft, values);
      dialog.close();
    });
  };
  paint();
  dialog.showModal();
}

// Only edit scalar settings in dedicated tables. Verify the entire parsed
// document before accepting a patch, including any unrelated metadata.
export function updateSettings(source: string, config: Config, params: Controls) {
  const expected = { ...parse(source), display: config.display, params, cells: config.cells };
  const tables = new Map<string, Record<string, unknown>>([
    ["display", { ...config.display }],
    ["params", { ...params }],
    ...Object.entries(config.cells).map(([id, v]): [string, Record<string, unknown>] => [
      "cells." + id,
      { ...v },
    ]),
  ]);
  const eol = source.includes("\r\n") ? "\r\n" : "\n";
  const lines: string[] = [];
  let current: Record<string, unknown> | undefined;
  const flush = () => {
    for (const [key, value] of Object.entries(current ?? {}))
      lines.push(key + " = " + JSON.stringify(value));
    current = undefined;
  };
  for (const line of source.split(/\r?\n/)) {
    if (/^\s*\[/.test(line)) {
      flush();
      const table = /^\s*\[\s*(display|params|cells\.\d{3})\s*\]\s*(?:#.*)?$/.exec(line)?.[1];
      if (table) {
        current = tables.get(table) ?? {};
        tables.delete(table);
        if (!Object.keys(current).length) {
          if (line.includes("#")) lines.push(line.slice(line.indexOf("#")));
          continue;
        }
      }
    }
    const pair = current && /^(\s*([\w-]+)\s*=\s*)([^#]*?)(\s*(?:#.*)?)$/.exec(line);
    if (current && pair) {
      const [, prefix, key, , comment] = pair;
      if (Object.hasOwn(current, key)) {
        lines.push(prefix + JSON.stringify(current[key]) + comment);
        delete current[key];
      } else if (comment.trim()) lines.push(comment);
    } else lines.push(line);
  }
  flush();
  for (const [name, values] of tables)
    if (Object.keys(values).length) {
      lines.push("", "[" + name + "]");
      current = values;
      flush();
    }
  const candidate = lines.join(eol).trimEnd() + eol;
  const canonical = (value: unknown): unknown =>
    value instanceof Date
      ? value
      : Array.isArray(value)
        ? value.map(canonical)
        : value && typeof value === "object"
          ? Object.fromEntries(
              Object.entries(value)
                .sort(([a], [b]) => a.localeCompare(b))
                .map(([k, v]) => [k, canonical(v)]),
            )
          : value;
  try {
    const updated = { params: {}, cells: {}, ...parse(candidate) };
    if (JSON.stringify(canonical(updated)) === JSON.stringify(canonical(expected)))
      return candidate;
  } catch {
    /* Inline and dotted settings may require a full serialization. */
  }
  if (
    source.includes("#") &&
    !confirm("These TOML settings require reformatting. Save without comments?")
  )
    throw Error("Changes cancelled.");
  return stringify(expected);
}
