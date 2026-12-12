import {
  createElement,
  PanelLeft,
  Notebook,
  SlidersHorizontal,
  Play,
  ChevronDown,
  Copy,
  Check,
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
  CloudCheck,
} from "lucide";
import { books, type Study } from "./notebooks";
import { execute, type Session, type Scope } from "./kernel";
import { configure, defaults, validate, cellId, type Controls } from "./config";
import { Scaling, ChartSpline, Blocks, Plus, Trash2 } from "lucide";
const glyphs = {
  Plus,
  Trash2,
  Scaling,
  ChartSpline,
  Blocks,
  PanelLeft,
  Notebook,
  SlidersHorizontal,
  Play,
  ChevronDown,
  Copy,
  Check,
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
  CloudCheck,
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
const names = Object.keys(books) as Study[];
let files: string[] = [];
let config = defaults();
let current: Study = "dunes";
let params: Controls = {};
let sessions: (Session | undefined)[] = [];
let results: Scope[] = [];
let epoch = 0;
let sequence = 0;
let pending: Session | undefined;
let images: HTMLCanvasElement[] = [];
let labels: string[] = [];
let selected = 0;
const root = document.querySelector<HTMLElement>("#study")!;
const find = <T extends HTMLElement = HTMLElement>(query: string) =>
  document.querySelector<T>(query)!;
const read = (key: string) => {
  try {
    return localStorage.getItem("astryx." + key);
  } catch {
    return null;
  }
};
function save(key: string, value: string) {
  try {
    localStorage.setItem("astryx." + key, value);
  } catch {
    find("#saved").textContent = "Session only";
  }
}
const esc = (s: string) =>
  s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
function cellMarkup(file: string, i: number) {
  return `
<article id="cell-${i}" data-index="${i}">
 <header>
  ${button("run", "Play", "Run " + file)} <span class="ts">TS</span>${file}
  <span class="timing"></span>
  ${i >= Object.keys(books[current].cells).length ? button("remove", "Trash2", "Delete cell") : button("restore", "RotateCcw", "Restore " + file)}${button("override", "Scaling", "Output settings for " + file)}${button("copy", "Copy", "Copy code")}${button("fold", "ChevronDown", "Toggle code")}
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
  ${names.map((k) => button(k, k === "math" ? "ChartSpline" : k === "web" ? "Blocks" : "Notebook", books[k].title, books[k].title)).join("")}
  <h2>Cells ${button("add", "Plus", "Add code cell")}</h2>
  <div id="links"></div></nav>
  <footer>${button("keys", "Keyboard", "Keyboard shortcuts", "Shortcuts")}${button("theme", "Moon", "Switch theme")}</footer>
</aside>
<button id="scrim" data-do="panel" aria-label="Dismiss sidebar"></button>
<div class="workspace">
 <div class="bar">
  <button data-do="panel" aria-label="Open sidebar" title="Open sidebar"><span class="astryx-mark" aria-hidden="true"></span></button><span class="crumb">Notebooks</span><span class="slash">/</span><span id="file"></span>
  <span id="saved" title="Changes saved in this browser">${icon("CloudCheck")} Saved</span>
  ${button("settings", "SlidersHorizontal", "Config", "<span>Config</span>")}
  ${button("all", "Play", "Run all cells", "Run all")}
 </div>
 <main>
  <div class="heading"><h1></h1>${button("shuffle", "Dices", "Randomize seed", "Shuffle")}</div>
  <p id="description"></p>
  <div id="cells"></div>${button("add", "Plus", "Append code cell", "Code cell")}
 </main>
</div>
<dialog id="config"></dialog><dialog id="viewer"><header><strong></strong>${button("download", "Download", "Save PNG")}${button("close", "X", "Close preview")}</header>
<div id="large"></div>
<div class="switch">${button("prev", "ChevronLeft", "Previous image")}<span></span>${button("next", "ChevronRight", "Next image")}</div>
</dialog>
<dialog id="help"><header><strong>Shortcuts</strong>${button("close", "X", "Close shortcuts")}</header>
<p>Run focused cell <kbd>Shift + Enter</kbd></p><p>Run all cells <kbd>⌘ / Ctrl + Enter</kbd></p><p>Browse preview <kbd>← / →</kbd></p><p>Close preview <kbd>Esc</kbd></p>
<p class="note">Run TypeScript with Shift + Enter. The last expression, display(value) and console.log appear below the code. Later cells can reuse named data from earlier runs. DOM nodes and functions stay in their cell. Edits save in this browser.</p>
${button("reset", "RotateCcw", "Restore example", "Restore current example")}</dialog>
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
function record() {
  save(
    "ts." + current,
    JSON.stringify({ code: inputs.map((input) => input.value), params, config }),
  );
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
    view("index" in value && Number.isInteger(value.index) ? Math.max(0, Number(value.index)) : 0);
  }
}
function stop() {
  epoch++;
  pending?.close();
  pending = undefined;
}
async function run(index?: number, silent = false) {
  stop();
  const revision = epoch;
  const todo = index === undefined ? files.map((_, i) => i) : [index];
  for (const i of todo) {
    const status = cells[i].querySelector(".timing")!;
    const t = performance.now();
    const code = inputs[i].value;
    const number = ++sequence;
    status.textContent = "Running…";
    cells[i].querySelector<HTMLElement>(".error")!.hidden = true;
    sessions[i]?.close();
    sessions[i] = undefined;
    results[i] = {};
    try {
      const scope = Object.assign(Object.create(null), ...results.slice(0, i));
      const session = execute(find("#out-" + i), files[i], code, scope, params, (type, data) => {
        if (sessions[i] === session) notify(i, type, data);
      });
      pending = sessions[i] = session;
      const values = await session.ready;
      if (revision !== epoch) return;
      pending = undefined;
      results[i] = values;
      if (inputs[i].value === code) {
        cells[i].classList.remove("stale");
        status.innerHTML =
          icon("Check") + "[" + number + "] " + Math.round(performance.now() - t) + " ms";
      }
    } catch (e) {
      if (revision !== epoch) return;
      pending = undefined;
      fail(i, (e as Error).message);
      return;
    }
  }
  if (!silent && index === undefined) toast("All cells ran");
}
function display(resetCode = false) {
  cells.forEach((cell, i) => {
    const local = config.cells[cellId(i)];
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
    books[current].title,
    files,
    config,
    params,
    (draft, next) => {
      const changed = Object.keys(next).some((k) => next[k] !== params[k]);
      if (
        current === "dunes" &&
        (!Number.isInteger(next.layers) ||
          next.layers < 2 ||
          next.layers > 24 ||
          next.grain < 0 ||
          next.grain > 1)
      )
        throw Error("Use 2–24 layers and grain between 0 and 1.");
      const resetCode = config.display.code !== draft.display.code;
      config = draft;
      params = next;
      record();
      display(resetCode);
      if (changed) void run();
      else toast("Config applied");
    },
    index,
  );
}
function append(code = "", focus = false) {
  const i = files.length;
  const file = Object.keys(books[current].cells)[i] ?? "cell-" + cellId(i) + ".ts";
  files.push(file);
  find("#links").insertAdjacentHTML(
    "beforeend",
    `<a href="#cell-${i}"><span class="ts">TS</span>${file}</a>`,
  );
  find("#cells").insertAdjacentHTML("beforeend", cellMarkup(file, i));
  const cell = find("#cell-" + i);
  cells.push(cell);
  const input = cell.querySelector("textarea")!;
  inputs.push(input);
  setSource(i, code);
  bind(input, i);
  if (focus) {
    display();
    record();
    root.classList.remove("open");
    input.focus({ preventScroll: true });
    cell.scrollIntoView({ block: "center" });
  }
}
function openBook(book: Study, reset = false) {
  stop();
  sessions.forEach((s) => s?.close());
  sessions = [];
  results = [];
  sequence = 0;
  current = book;
  const { title, description } = books[book];
  root.dataset.book = book;
  document.title = title + " · Astryx";
  find("h1").textContent = title;
  find("#description").textContent = description;
  find("#file").textContent = title.toLowerCase().replaceAll(" ", "-") + ".astryx";
  find('[data-do="shuffle"]').hidden = book !== "dunes";
  names.forEach((k) => find('[data-do="' + k + '"]').classList.toggle("active", k === book));
  find("#links").replaceChildren();
  find("#cells").replaceChildren();
  inputs = [];
  cells = [];
  files = [];
  images = [];
  let code = Object.values(books[book].cells);
  params = { ...books[book].params };
  config = defaults();
  if (!reset) {
    try {
      const saved = JSON.parse(read("ts." + book) ?? "null");
      if (saved) {
        if (
          Array.isArray(saved.code) &&
          saved.code.length >= code.length &&
          saved.code.every((c: unknown) => typeof c === "string")
        )
          code = saved.code;
        config = validate(saved.config.display, saved.config.cells, code.length);
        for (const k of Object.keys(params))
          if (Number.isFinite(saved.params[k])) params[k] = saved.params[k];
      }
    } catch {
      toast("Opened default settings");
    }
  }
  code.forEach((line) => append(line));
  display(true);
  record();
  root.classList.remove("open");
  window.scrollTo({ top: 0, behavior: "instant" });
  void run(undefined, true);
}
function view(i: number) {
  selected = (i + images.length) % images.length;
  const image = new Image();
  image.src = images[selected].toDataURL();
  image.alt = labels[selected];
  find("#large").replaceChildren(image);
  find("#viewer strong").textContent = books[current].title + " / " + image.alt;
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
  document.documentElement.classList.toggle("night", dark);
  find('[data-do="theme"]').innerHTML = icon(dark ? "Sun" : "Moon");
  sessions.forEach((s) => s?.port.postMessage({ dark }));
  save("theme", dark ? "dark" : "light");
}
function bind(input: HTMLTextAreaElement, i: number) {
  input.oninput = () => {
    paint(input);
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
  if (target.closest("nav a")) root.classList.remove("open");
  const btn = target.closest<HTMLButtonElement>("button");
  if (!btn) return;
  const i = Number(btn.closest("article")?.dataset.index ?? 0);
  const action = btn.dataset.do!;
  if (names.includes(action as Study)) {
    const url = new URL(location.href);
    url.hash = "";
    url.searchParams.set("book", action);
    history.replaceState(null, "", url);
    openBook(action as Study);
    return;
  }
  switch (action) {
    case "panel":
      root.classList.toggle(matchMedia("(max-width: 850px)").matches ? "open" : "collapsed");
      break;
    case "theme":
      switchTheme(!document.documentElement.classList.contains("night"));
      break;
    case "keys":
      find<HTMLDialogElement>("#help").showModal();
      break;
    case "reset":
      find<HTMLDialogElement>("#help").close();
      if (confirm("Restore all original cells and discard your edits in this notebook?"))
        openBook(current, true);
      break;
    case "settings":
      settings();
      break;
    case "override":
      settings(i);
      break;
    case "add":
      append("", true);
      break;
    case "remove": {
      if (inputs[i].value && !confirm("Delete this code cell?")) return;
      stop();
      inputs.splice(i, 1);
      const next: typeof config.cells = {};
      for (const [id, val] of Object.entries(config.cells)) {
        if (Number(id) !== i + 1) next[cellId(Number(id) - 1 - (Number(id) > i + 1 ? 1 : 0))] = val;
      }
      config.cells = next;
      record();
      openBook(current);
      break;
    }
    case "restore": {
      const original = books[current].cells[files[i]];
      if (
        original !== inputs[i].value &&
        confirm("Restore the original code for " + files[i] + "?")
      ) {
        setSource(i, original);
        record();
        void run(i);
      }
      break;
    }
    case "shuffle":
      params.seed = Math.floor(Math.random() * 10000);
      record();
      void run();
      break;
    case "all":
      void run();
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
document.onkeydown = (e) => {
  if (viewer.open) {
    if (e.key === "ArrowRight") view(selected + 1);
    if (e.key === "ArrowLeft") view(selected - 1);
    return;
  }
  if (document.querySelector("dialog[open]")) return;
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
switchTheme(read("theme") === "dark");
const selectedBook = new URL(location.href).searchParams.get("book") as Study;
openBook(names.includes(selectedBook) ? selectedBook : "dunes");
