import {
  createElement,
  PanelLeft,
  Notebook,
  SlidersHorizontal,
  Play,
  ChevronDown,
  Copy,
  Check,
  FolderOpen,
  Download,
  Expand,
  X,
  Moon,
  Sun,
  Keyboard,
  Dices,
  RotateCcw,
  ChevronLeft,
  ChevronRight,
} from "lucide";
import { execute, type Session, type Scope } from "../../runtime-browser/src/kernel";
import { parseNotebook } from "@astryx/core/config";
import { runNotebook } from "@astryx/core/engine";
import type { NotebookSource } from "@astryx/core/model";
import type { MountOptions, NotebookHandle } from "./index";
import { connect } from "./local";
import { renderResult, renderStatic } from "./render";
import { configure, validate, updateSettings } from "./config";
import { parse } from "smol-toml";
import { pack, unpack } from "@astryx/core/archive";
import brand from "./brand.css?raw";
import styles from "./study.css?raw";
export { pack, unpack } from "@astryx/core/archive";
export { createNotebook } from "@astryx/core/config";
import { Save, Square, Scaling, Plus, Trash2 } from "lucide";
const glyphs = {
  Save,
  Square,
  Plus,
  Trash2,
  Scaling,
  PanelLeft,
  Notebook,
  SlidersHorizontal,
  Play,
  ChevronDown,
  Copy,
  Check,
  FolderOpen,
  Download,
  Expand,
  X,
  Moon,
  Sun,
  Keyboard,
  Dices,
  RotateCcw,
  ChevronLeft,
  ChevronRight,
};
type Icon = keyof typeof glyphs;
function icon(key: Icon) {
  return createElement(glyphs[key], {
    width: 17,
    height: 17,
    "stroke-width": 1.65,
    "aria-hidden": "true",
  }).outerHTML;
}
function button(action: string, glyph: Icon, label: string, caption = "") {
  return `<button data-do="${action}" title="${label}" aria-label="${label}">${icon(glyph)}${caption}</button>`;
}
export function mount(element: HTMLElement, options: MountOptions): NotebookHandle {
  const base = structuredClone(options.notebook);
  const initial = parseNotebook(base);
  const current = initial.id;
  const readOnly = options.mode === "viewer";
  const local = options.localRevision ? connect(current, options.localRevision) : undefined;
  const key =
    options.storageKey && !local && !readOnly
      ? "astryx." + options.storageKey + "." + current
      : undefined;
  const container = document.createElement("div");
  const shadow = container.attachShadow({ mode: "open" });
  const style = document.createElement("style");
  style.textContent = brand + "\n" + styles;
  const root = document.createElement("div");
  root.className =
    "shell" + (options.mode !== "editor" ? " embedded" : "") + (readOnly ? " viewer" : "");
  shadow.append(style, root);
  const find = <T extends HTMLElement = HTMLElement>(selector: string) =>
    root.querySelector<T>(selector)!;
  let disposed = false,
    dirty = false,
    queued = Promise.resolve();
  let controller: AbortController | undefined;
  let files: string[] = [];
  let source = structuredClone(base);
  let params = initial.params;
  let config = validate({}, {}, []);
  let issued = 0;
  let sessions: (Session | undefined)[] = [];
  let results: Scope[] = [];
  let epoch = 0;
  let sequence = 0;
  let pending: Session | undefined;
  let images: HTMLCanvasElement[] = [];
  let labels: string[] = [];
  let selected = 0;
  const catalog = options.catalog ?? [{ id: current, title: initial.title }];
  const esc = (s: string) =>
    s
      .replaceAll("&", "&amp;")
      .replaceAll('"', "&quot;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;");
  function cellMarkup(path: string, i: number) {
    const file = path.replace(/^\d{3}-/, ""),
      ext = path.split(".").pop()!;
    return `
<article id="cell-${i}" data-index="${i}">
 <header>
  ${button("run", "Play", "Run " + file)} <span class="ts">${ext.toUpperCase()}</span>${file}
  <span class="timing"></span>
  ${local && ext === "ts" ? button("check", "Check", "Check types") : ""}
 ${local && ext === "html" ? button("html", "Download", "Export HTML") + button("png", "Expand", "Save PNG") : ""}
 ${!Object.hasOwn(base.files, path) ? button("remove", "Trash2", "Delete cell") : button("restore", "RotateCcw", "Restore " + file)}${button("override", "Scaling", "Output settings for " + file)}${button("copy", "Copy", "Copy code")}${button("fold", "ChevronDown", "Toggle code")}
 </header>
 <div class="editor"><div class="code"><pre aria-hidden="true"></pre><textarea autocapitalize="off" autocorrect="off" autocomplete="off" spellcheck="false" wrap="soft" aria-label="Edit ${file}"></textarea></div></div>
 <div class="error" role="alert" hidden></div>
 <section class="out" id="out-${i}"></section>
</article>`;
  }
  root.innerHTML = `
<aside>
  <div class="logo"><span class="astryx-mark" aria-hidden="true"></span>Astryx ${button("panel", "PanelLeft", "Close sidebar")}</div>
  <nav><h2>Notebooks</h2>
  ${catalog.map(({ id, title }, i) => button("select-" + i, "Notebook", esc(title), esc(title))).join("")}
  <h2>Cells ${button("add", "Plus", "Add code cell")}</h2>
  <div id="links"></div></nav>
  <footer>${button("keys", "Keyboard", "Keyboard shortcuts", "Shortcuts")}${button("theme", "Moon", "Switch theme")}</footer>
</aside>
<button id="scrim" data-do="panel" aria-label="Dismiss sidebar"></button>
<div class="workspace">
 <div class="bar">
  <button data-do="panel" aria-label="Open sidebar" title="Open sidebar"><span class="astryx-mark" aria-hidden="true"></span></button><span class="crumb">Notebooks</span><span class="slash">/</span><span id="file"></span>
  <span id="saved"></span>
  ${local ? button("save", "Save", "Save to workspace") : ""}
  ${options.onImport ? button("import", "FolderOpen", "Open notebook ZIP") : ""}
  ${button("zip", "Download", "Download notebook")}
  ${button("settings", "SlidersHorizontal", "Config", "<span>Config</span>")}
  ${button("all", "Play", "Run all cells", "Run all")}
 </div>
 <main>
  <div class="heading"><h1></h1>${button("shuffle", "Dices", "Randomize seed", "Shuffle")}</div>
  <p id="description"></p><p id="status" role="status"></p>
  <div id="cells"></div>${button("add", "Plus", "Append code cell", "Code cell")}
 </main>
</div>
<dialog id="config"></dialog><dialog id="viewer"><header><strong></strong>${button("download", "Download", "Save PNG")}${button("close", "X", "Close preview")}</header>
<div id="large"></div>
<div class="switch">${button("prev", "ChevronLeft", "Previous image")}<span></span>${button("next", "ChevronRight", "Next image")}</div>
</dialog>
<dialog id="help"><header><strong>Shortcuts</strong>${button("close", "X", "Close shortcuts")}</header>
<p>Run focused cell <kbd>Shift + Enter</kbd></p><p>Run all cells <kbd>⌘ / Ctrl + Enter</kbd></p><p>Browse preview <kbd>← / →</kbd></p><p>Close preview <kbd>Esc</kbd></p>
<p class="note">Use export default to return a value and cell("001") to read it from another cell. Running a cell reruns its dependencies. Download the ZIP to take your source with you.</p>
${button("reset", "RotateCcw", "Restore notebook", "Restore notebook")}</dialog>
<div role="status" id="toast"></div>`;
  let cells: HTMLElement[] = [];
  let inputs: HTMLTextAreaElement[] = [];
  const viewer = find<HTMLDialogElement>("#viewer");
  let timeout = 0;
  function toast(message: string) {
    const target = find("#toast");
    target.textContent = message;
    target.classList.add("show");
    clearTimeout(timeout);
    timeout = window.setTimeout(() => target.classList.remove("show"), 1900);
  }
  function paint(input: HTMLTextAreaElement) {
    const code = input.value;
    const tokens =
      /\/\/[^\n]*|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|\x60[^\x60]*\x60|\b(?:const|let|class|extends|function|return|if|else|for|of|new|true|false|undefined|number|string|await|async|this)\b|\b\w+(?=\()|\b\d+(?:\.\d+)?\b/g;
    let cursor = 0,
      html = "";
    for (const match of code.matchAll(tokens)) {
      const t = match[0],
        i = match.index!;
      const cls = t.startsWith("//")
        ? "comment"
        : /^["'\x60]/.test(t)
          ? "str"
          : /^\d/.test(t)
            ? "num"
            : code[i + t.length] === "("
              ? "fn"
              : "keyword";
      html += esc(code.slice(cursor, i)) + '<span class="' + cls + '">' + esc(t) + "</span>";
      cursor = i + t.length;
    }
    const lines = (html + esc(code.slice(cursor))).split("\n");
    input.previousElementSibling!.innerHTML =
      lines.map((line, i) => '<span class="gutter">' + (i + 1) + "</span>" + line).join("\n") +
      "\u200b";
  }
  function snapshot(): NotebookSource {
    return {
      id: current,
      toml: source.toml,
      files: Object.fromEntries(
        files.map((f, i) => [
          f,
          source.files[f]?.replace(/\r\n?/g, "\n") === inputs[i].value
            ? source.files[f]
            : inputs[i].value,
        ]),
      ),
    };
  }
  function record() {
    if (readOnly) return;
    dirty = true;
    const next = snapshot();
    find("#saved").textContent = "Edited";
    if (key) {
      try {
        localStorage.setItem(key, JSON.stringify(next));
        find("#saved").textContent = "Saved locally";
      } catch {
        find("#saved").textContent = "Session only";
      }
    }
    options.onChange?.(next);
  }
  async function persist() {
    if (!local || !dirty) return;
    const doc = snapshot();
    const task = queued.then(() => local.save(doc));
    queued = task.catch(() => {});
    await task;
    if (JSON.stringify(doc) === JSON.stringify(snapshot())) {
      dirty = false;
      find("#saved").textContent = "Saved";
    }
  }
  function setSource(i: number, text: string) {
    inputs[i].value = text;
    paint(inputs[i]);
  }
  function fail(i: number, value: unknown) {
    const cell = cells[i];
    const message = cell.querySelector<HTMLElement>(".error")!;
    message.textContent = String(value);
    message.hidden = false;
    cell.querySelector(".timing")!.textContent = "Error";
    cell.classList.add("stale");
  }
  function notify(i: number, type: string, value: unknown) {
    if (type === "error") fail(i, value);
    if (type === "png" && value instanceof Blob && value.type === "image/png") {
      const url = URL.createObjectURL(value);
      download(url, "sheet");
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
    if (
      type === "preview" &&
      value &&
      typeof value === "object" &&
      "images" in value &&
      Array.isArray(value.images)
    ) {
      const list = value.images.slice(0, 12).filter((item) => item?.pixels instanceof ImageData);
      if (!list.length) return;
      labels = list.map((item) => String(item.name));
      images = list.map(({ pixels }) => {
        const c = document.createElement("canvas");
        c.width = pixels.width;
        c.height = pixels.height;
        c.getContext("2d")!.putImageData(pixels, 0, 0);
        return c;
      });
      view(
        "index" in value && Number.isInteger(value.index) ? Math.max(0, Number(value.index)) : 0,
      );
    }
  }
  function stop() {
    epoch++;
    controller?.abort();
    controller = undefined;
    pending?.close();
    pending = undefined;
    for (const cell of cells) {
      const status = cell.querySelector(".timing")!;
      if (status.textContent === "Running…") status.textContent = "Stopped";
    }
    find("[data-do=all]").innerHTML = icon("Play") + "Run all";
  }
  function complete(i: number, ms: number) {
    cells[i].classList.remove("stale");
    cells[i].querySelector<HTMLElement>(".error")!.hidden = true;
    cells[i].querySelector(".timing")!.innerHTML =
      icon("Check") + "[" + ++sequence + "] " + Math.round(ms) + " ms";
  }
  async function run(index?: number, silent = false, propagate = false) {
    if (readOnly || disposed) return;
    stop();
    const token = epoch;
    controller = new AbortController();
    const { signal } = controller;
    const target = index === undefined ? undefined : files[index].slice(0, 3);
    let active = index ?? 0;
    find("[data-do=all]").innerHTML = icon("Square") + "Stop";
    find("#status").textContent = "";
    try {
      const book = parseNotebook(snapshot());
      if (local) await persist();
      signal.throwIfAborted();
      for (const [i, cell] of book.cells.entries()) {
        if (
          cell.ext !== "js" &&
          cell.ext !== "ts" &&
          (target === undefined || target === cell.id)
        ) {
          active = i;
          renderStatic(find("#out-" + i), cell, book);
          complete(i, 0);
        }
      }
      if (book.runtime === "bun") {
        if (!local) throw Error("Open this notebook with the local Astryx CLI to run Bun cells.");
        const reports = await local.run(target, signal);
        signal.throwIfAborted();
        for (const report of reports) {
          const i = book.cells.findIndex((c) => c.id === report.id);
          renderResult(find("#out-" + i), report);
          if (!report.ok) {
            active = i;
            throw Error(report.error || "Cell failed");
          }
          complete(i, report.durationMs);
        }
      } else {
        await runNotebook(
          book,
          async ({ cell, inputs: deps }) => {
            const i = book.cells.indexOf(cell);
            active = i;
            if (!["js", "ts"].includes(cell.ext))
              return cell.ext === "json" ? JSON.parse(cell.body) : cell.body;
            const t = performance.now();
            cells[i].querySelector(".timing")!.textContent = "Running…";
            sessions[i]?.close();
            sessions[i] = undefined;
            results[i] = {};
            const scope = Object.assign(Object.create(null), ...results.slice(0, i));
            const session = execute(
              find("#out-" + i),
              files[i],
              cell.body,
              scope,
              params,
              deps,
              root.classList.contains("night"),
              book.limits.timeoutMs,
              (type, data) => {
                if (!disposed && sessions[i] === session) notify(i, type, data);
              },
            );
            pending = sessions[i] = session;
            const { bindings, result } = await session.ready;
            signal.throwIfAborted();
            pending = undefined;
            results[i] = bindings;
            complete(i, performance.now() - t);
            return result;
          },
          target,
          signal,
        );
      }
      if (!silent && index === undefined) toast("All cells ran");
    } catch (e) {
      if (signal.aborted) return;
      const message = (e as Error).message;
      const fault = files.findIndex((f) => message.startsWith(f + ":"));
      if (cells[active]) fail(fault >= 0 ? fault : active, message);
      else find("#status").textContent = message;
      if (propagate) throw e;
    } finally {
      if (token === epoch) {
        controller = undefined;
        pending = undefined;
        find("[data-do=all]").innerHTML = icon("Play") + "Run all";
      }
    }
  }
  function display(resetCode = false) {
    cells.forEach((cell, i) => {
      const local = config.cells[files[i].slice(0, 3)];
      const { width, height } = { ...config.display, ...local };
      const out = find("#out-" + i);
      out.style.width = typeof width === "number" ? width + "px" : width;
      out.style.height = typeof height === "number" ? height + "px" : height;
      cell.querySelector("[data-do=override]")!.classList.toggle("active", !!local);
      if (resetCode) {
        cell.classList.toggle("folded", !config.display.code);
        cell
          .querySelector("[data-do=fold]")!
          .setAttribute("aria-expanded", String(config.display.code));
      }
    });
  }
  function settings(index?: number) {
    configure(
      find<HTMLDialogElement>("#config"),
      initial.title,
      files,
      config,
      params,
      (draft, next) => {
        const changed = Object.keys(next).some((k) => next[k] !== params[k]);
        const resetCode = config.display.code !== draft.display.code;
        source.toml = updateSettings(source.toml, draft, next);
        config = draft;
        params = next;
        if (changed) stop();
        record();
        display(resetCode);
        if (changed && initial.runtime === "browser") void run();
        else toast("Config applied");
      },
      index,
    );
  }
  function append(file: string, code: string, focus = false) {
    const i = files.length;
    files.push(file);
    find("#links").insertAdjacentHTML(
      "beforeend",
      `<a href="#cell-${i}"><span class="ts">${file.split(".").pop()!.toUpperCase()}</span>${file.replace(/^\d{3}-/, "")}</a>`,
    );
    find("#cells").insertAdjacentHTML("beforeend", cellMarkup(file, i));
    const cell = find("#cell-" + i);
    cells.push(cell);
    const input = cell.querySelector("textarea")!;
    input.readOnly = readOnly;
    inputs.push(input);
    setSource(i, code);
    if (!readOnly) bind(input, i);
    if (focus) {
      display();
      record();
      root.classList.remove("open");
      input.focus({ preventScroll: true });
      cell.scrollIntoView({ block: "center" });
    }
  }
  function openBook(doc: NotebookSource, auto = false) {
    const book = parseNotebook(doc);
    const settings = parse(doc.toml);
    const cfg = validate(
      settings.display ?? {},
      settings.cells ?? {},
      book.cells.map((c) => c.id),
    );
    stop();
    sessions.forEach((s) => s?.close());
    sessions = [];
    results = [];
    sequence = 0;
    source = doc;
    config = cfg;
    params = book.params;
    find("h1").textContent = book.title;
    find("#description").textContent = book.description;
    find("#file").textContent = current + ".astryx";
    find('[data-do="shuffle"]').hidden =
      !Object.hasOwn(params, "seed") || book.runtime !== "browser";
    catalog.forEach(({ id }, i) =>
      find('[data-do="select-' + i + '"]').classList.toggle("active", id === current),
    );
    find("#links").replaceChildren();
    find("#cells").replaceChildren();
    inputs = [];
    cells = [];
    files = [];
    images = [];
    for (const c of book.cells) {
      issued = Math.max(issued, Number(c.id));
      append(c.filename, c.body);
    }
    display(true);
    for (const [i, c] of book.cells.entries()) {
      if (!["ts", "js"].includes(c.ext)) {
        try {
          renderStatic(find("#out-" + i), c, book);
        } catch (e) {
          fail(i, (e as Error).message);
        }
      }
    }
    if (auto && book.runtime === "browser" && !readOnly) void run(undefined, true);
  }
  function view(i: number) {
    selected = (i + images.length) % images.length;
    const image = new Image();
    image.src = images[selected].toDataURL();
    image.alt = labels[selected];
    find("#large").replaceChildren(image);
    find("#viewer strong").textContent = initial.title + " / " + image.alt;
    find(".switch span").textContent = selected + 1 + " / " + images.length;
    if (!viewer.open) viewer.showModal();
  }
  function download(url: string, name: string) {
    const a = document.createElement("a");
    a.href = url;
    a.download = current + "-" + params.seed + "-" + name + ".png";
    a.click();
  }
  async function copy(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      toast(text.startsWith("#") ? text + " copied" : "Code copied");
    } catch {
      window.prompt("Copy selection", text);
    }
  }
  function switchTheme(dark: boolean) {
    root.classList.toggle("night", dark);
    find('[data-do="theme"]').innerHTML = icon(dark ? "Sun" : "Moon");
    sessions.forEach((s) => s?.port.postMessage({ dark }));
    if (key)
      try {
        localStorage.setItem("astryx.theme", dark ? "dark" : "light");
      } catch {}
  }
  function bind(input: HTMLTextAreaElement, i: number) {
    input.oninput = () => {
      stop();
      results[i] = {};
      paint(input);
      // Named bindings can be used by any later browser cell.
      for (let j = i + 1; j < cells.length; j++) {
        results[j] = {};
        if (cells[j].querySelector(".timing")?.textContent) cells[j].classList.add("stale");
      }
      record();
      cells[i].classList.add("stale");
      cells[i].querySelector(".timing")!.textContent = "Edited";
    };
    input.onscroll = () => {
      input.previousElementSibling!.scrollLeft = input.scrollLeft;
    };
    input.onkeydown = (e) => {
      if (e.ctrlKey || e.metaKey || e.shiftKey) return;
      if (e.key === "Tab" || e.key === "Enter") {
        e.preventDefault();
        const line = input.value.slice(0, input.selectionStart).split("\n").pop()!;
        const indent = line.match(/^ */)![0] + (/[({[]\s*$/.test(line) ? "  " : "");
        const text = e.key === "Tab" ? "  " : "\n" + indent;
        if (!document.execCommand("insertText", false, text)) {
          input.setRangeText(text, input.selectionStart, input.selectionEnd, "end");
          input.dispatchEvent(new Event("input"));
        }
      }
    };
  }
  root.onclick = (e) => {
    const target = e.target as HTMLElement;
    const link = target.closest("nav a");
    if (link) {
      e.preventDefault();
      root.classList.remove("open");
      find(link.getAttribute("href")!).scrollIntoView();
      return;
    }
    const btn = target.closest<HTMLButtonElement>("button");
    if (!btn) return;
    const i = Number(btn.closest("article")?.dataset.index ?? 0);
    const action = btn.dataset.do!;
    if (action?.startsWith("select-")) {
      if (!key && dirty && !confirm("Discard unsaved edits?")) return;
      options.onSelect?.(catalog[Number(action.slice(7))].id);
      return;
    }
    if (
      readOnly &&
      !["panel", "copy", "fold", "theme", "close", "zip", "import", "keys"].includes(action)
    )
      return;
    switch (action) {
      case "panel":
        root.classList.toggle(matchMedia("(max-width: 850px)").matches ? "open" : "collapsed");
        break;
      case "theme":
        switchTheme(!root.classList.contains("night"));
        break;
      case "keys":
        find<HTMLDialogElement>("#help").showModal();
        break;
      case "reset":
        find<HTMLDialogElement>("#help").close();
        if (confirm("Restore all original cells and discard your edits in this notebook?")) {
          openBook(structuredClone(base), options.autoRun);
          record();
        }
        break;
      case "settings":
        settings();
        break;
      case "override":
        settings(i);
        break;
      case "import": {
        if (!key && dirty && !confirm("Discard unsaved edits?")) return;
        const picker = document.createElement("input");
        picker.type = "file";
        picker.accept = ".zip";
        picker.onchange = async () => {
          const file = picker.files?.[0];
          if (!file) return;
          try {
            if (file.size > 10 * 1024 * 1024) throw Error("Choose a notebook ZIP under 10 MiB");
            const doc = unpack(new Uint8Array(await file.arrayBuffer()));
            if (!disposed) options.onImport?.(doc);
          } catch (e) {
            find("#status").textContent = (e as Error).message;
          }
        };
        picker.click();
        break;
      }
      case "zip": {
        const bytes = pack(snapshot());
        const url = URL.createObjectURL(
          new Blob([new Uint8Array(bytes)], { type: "application/zip" }),
        );
        const a = document.createElement("a");
        a.href = url;
        a.download = current + ".astryx.zip";
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        break;
      }
      case "save":
        void persist().catch((e) => (find("#status").textContent = e.message));
        break;
      case "check":
      case "html":
      case "png": {
        if (!local) return;
        stop();
        controller = new AbortController();
        const { signal } = controller;
        void persist()
          .then(() => local.utility(action, files[i].slice(0, 3), signal))
          .then((res) => {
            if (signal.aborted) return;
            if (res.error) fail(i, res.stdout || res.stderr || res.error);
            else toast(res.path ?? "Types checked");
          })
          .catch((e) => {
            if (!signal.aborted) fail(i, e.message);
          })
          .finally(() => {
            if (controller?.signal === signal) controller = undefined;
          });
        break;
      }
      case "add":
        if (issued >= 999) {
          toast("Cell limit reached");
          break;
        }
        append(String(++issued).padStart(3, "0") + ".ts", "", true);
        break;
      case "remove": {
        if (inputs[i].value && !confirm("Delete this code cell?")) return;
        stop();
        const doc = snapshot();
        delete doc.files[files[i]];
        const id = files[i].slice(0, 3);
        if (config.cells[id]) {
          const next = structuredClone(config);
          delete next.cells[id];
          try {
            doc.toml = updateSettings(source.toml, next, params);
          } catch {
            return;
          }
        }
        openBook(doc);
        record();
        break;
      }
      case "restore": {
        const original = base.files[files[i]];
        if (
          original !== inputs[i].value &&
          confirm("Restore the original code for " + files[i] + "?")
        ) {
          setSource(i, original);
          record();
          if (initial.runtime === "browser") void run(i);
        }
        break;
      }
      case "shuffle": {
        const next = { ...params, seed: Math.floor(Math.random() * 10000) };
        try {
          source.toml = updateSettings(source.toml, config, next);
        } catch {
          return;
        }
        params = next;
        record();
        void run();
        break;
      }
      case "all":
        if (controller) stop();
        else void run();
        break;
      case "run":
        void run(i);
        break;
      case "copy":
        void copy(inputs[i].value);
        break;
      case "fold": {
        const folded = cells[i].classList.toggle("folded");
        btn.setAttribute("aria-expanded", String(!folded));
        break;
      }
      case "view":
        view(Number(btn.dataset.image));
        break;
      case "next":
        view(selected + 1);
        break;
      case "prev":
        view(selected - 1);
        break;
      case "close":
        btn.closest("dialog")!.close();
        break;
      case "download":
        download(images[selected].toDataURL(), labels[selected]);
        break;
    }
  };
  root.onkeydown = (e) => {
    if (viewer.open) {
      if (e.key === "ArrowRight") view(selected + 1);
      if (e.key === "ArrowLeft") view(selected - 1);
      return;
    }
    if (readOnly || root.querySelector("dialog[open]")) return;
    if (e.key === "Escape") root.classList.remove("open");
    if (e.key !== "Enter") return;
    const index = inputs.indexOf(e.target as HTMLTextAreaElement);
    if (e.ctrlKey || e.metaKey) {
      e.preventDefault();
      run();
    } else if (e.shiftKey && index >= 0) {
      e.preventDefault();
      void run(index);
      if (inputs[index + 1] && !cells[index + 1].classList.contains("folded")) {
        inputs[index + 1].focus({ preventScroll: true });
        cells[index + 1].scrollIntoView({ block: "nearest" });
      }
    }
  };
  element.append(container);
  let start = structuredClone(base);
  let restored = false;
  if (key) {
    try {
      const saved = localStorage.getItem(key);
      if (saved) {
        const doc = JSON.parse(saved);
        if (doc.id === current) {
          parseNotebook(doc);
          start = doc;
          restored = true;
        }
      }
      switchTheme(localStorage.getItem("astryx.theme") === "dark");
    } catch {
      toast("Stored copy unavailable");
    }
  }
  try {
    openBook(start, options.autoRun && !restored);
  } catch (e) {
    container.remove();
    throw e;
  }
  find("#saved").textContent = local ? "Local" : key ? "Browser" : "";
  return {
    run: async (id?: string) => {
      const i = files.findIndex((f) => f.slice(0, 3) === id);
      if (id !== undefined && i < 0) throw Error("Unknown cell " + id);
      await run(id === undefined ? undefined : i, false, true);
    },
    stop,
    snapshot,
    save: persist,
    destroy() {
      disposed = true;
      stop();
      sessions.forEach((s) => s?.close());
      clearTimeout(timeout);
      container.remove();
    },
  };
}
